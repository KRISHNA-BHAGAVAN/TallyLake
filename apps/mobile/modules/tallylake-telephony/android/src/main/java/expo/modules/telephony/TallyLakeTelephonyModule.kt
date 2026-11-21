package expo.modules.telephony

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.telephony.SmsManager
import android.telephony.SubscriptionInfo
import android.telephony.SubscriptionManager
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TallyLakeTelephonyModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React application context is null")

  override fun definition() = ModuleDefinition {
    Name("TallyLakeTelephony")

    AsyncFunction("isTelephonyAvailable") {
      val pm = context.packageManager
      pm.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
    }

    AsyncFunction("hasPermissions") {
      val phoneState = ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED
      val sendSms = ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED
      phoneState && sendSms
    }

    AsyncFunction("getActiveSimCards") { promise: Promise ->
      try {
        val permission = ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE)
        if (permission != PackageManager.PERMISSION_GRANTED) {
          promise.resolve(emptyList<Bundle>())
          return@AsyncFunction
        }

        val subscriptionManager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
          context.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as? SubscriptionManager
        } else {
          null
        }

        if (subscriptionManager == null) {
          promise.resolve(emptyList<Bundle>())
          return@AsyncFunction
        }

        val activeList: List<SubscriptionInfo>? = subscriptionManager.activeSubscriptionInfoList
        if (activeList == null || activeList.isEmpty()) {
          promise.resolve(emptyList<Bundle>())
          return@AsyncFunction
        }

        val results = ArrayList<Bundle>()
        for (info in activeList) {
          val bundle = Bundle().apply {
            putInt("slotIndex", info.simSlotIndex)
            putInt("subscriptionId", info.subscriptionId)
            putString("carrierName", info.carrierName?.toString() ?: "SIM ${info.simSlotIndex + 1}")
            putString("displayName", info.displayName?.toString() ?: "SIM ${info.simSlotIndex + 1}")
            putString("countryIso", info.countryIso ?: "")
          }
          results.add(bundle)
        }
        promise.resolve(results)
      } catch (e: Exception) {
        promise.reject("SIM_DETECTION_ERROR", e.message ?: "Failed to read SIM cards", e)
      }
    }

    AsyncFunction("sendDirectSms") { phoneNumber: String, message: String, subscriptionId: Int?, promise: Promise ->
      try {
        val sendSmsPermission = ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS)
        if (sendSmsPermission != PackageManager.PERMISSION_GRANTED) {
          promise.reject("PERMISSION_DENIED", "SEND_SMS permission not granted", null)
          return@AsyncFunction
        }

        val smsManager: SmsManager = if (subscriptionId != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val baseManager = context.getSystemService(SmsManager::class.java)
            baseManager?.createForSubscriptionId(subscriptionId) ?: SmsManager.getSmsManagerForSubscriptionId(subscriptionId)
          } else {
            @Suppress("DEPRECATION")
            SmsManager.getSmsManagerForSubscriptionId(subscriptionId)
          }
        } else {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            context.getSystemService(SmsManager::class.java) ?: @Suppress("DEPRECATION") SmsManager.getDefault()
          } else {
            @Suppress("DEPRECATION")
            SmsManager.getDefault()
          }
        }

        val parts = smsManager.divideMessage(message)
        if (parts.size > 1) {
          smsManager.sendMultipartTextMessage(phoneNumber, null, parts, null, null)
        } else {
          smsManager.sendTextMessage(phoneNumber, null, message, null, null)
        }

        val res = Bundle().apply {
          putBoolean("success", true)
        }
        promise.resolve(res)
      } catch (e: Exception) {
        promise.reject("SEND_SMS_ERROR", e.message ?: "Failed to send SMS", e)
      }
    }
  }
}
