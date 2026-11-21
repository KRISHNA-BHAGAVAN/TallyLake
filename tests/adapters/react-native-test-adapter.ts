/**
 * React Native test adapter for Node.js test environment
 */
export const Platform = {
  OS: 'android' as 'android' | 'ios' | 'web',
  select: (obj: any) => obj.android ?? obj.default,
};

export function setPlatformOS(os: 'android' | 'ios' | 'web') {
  Platform.OS = os;
}

export function resetPlatform() {
  Platform.OS = 'android';
}

export const StyleSheet = {
  create: (styles: any) => styles,
  flatten: (style: any) => style,
};

export const View = 'View';
export const Text = 'Text';
export const TouchableOpacity = 'TouchableOpacity';
export const TouchableWithoutFeedback = 'TouchableWithoutFeedback';
export const Modal = 'Modal';
export const ScrollView = 'ScrollView';
export const FlatList = 'FlatList';
export const TextInput = 'TextInput';
export const KeyboardAvoidingView = 'KeyboardAvoidingView';
export const Pressable = 'Pressable';
export const Image = 'Image';
export const ActivityIndicator = 'ActivityIndicator';

export const Alert = {
  alert: () => {},
  prompt: () => {},
};

export const Linking = {
  canOpenURL: async (_url: string) => true,
  openURL: async (_url: string) => true,
  getInitialURL: async () => null,
  addEventListener: () => ({ remove: () => {} }),
};

export const Share = {
  share: async (content?: any, options?: any) => ({ action: 'sharedAction' }),
};

export const PermissionsAndroid = {
  PERMISSIONS: {
    READ_PHONE_STATE: 'android.permission.READ_PHONE_STATE',
    SEND_SMS: 'android.permission.SEND_SMS',
    READ_SMS: 'android.permission.READ_SMS',
    READ_CONTACTS: 'android.permission.READ_CONTACTS',
    WRITE_CONTACTS: 'android.permission.WRITE_CONTACTS',
  },
  RESULTS: {
    GRANTED: 'granted',
    DENIED: 'denied',
    NEVER_ASK_AGAIN: 'never_ask_again',
  },
  request: async () => 'granted',
  requestMultiple: async (perms: string[]) => {
    const res: Record<string, string> = {};
    for (const p of perms) {
      res[p] = 'granted';
    }
    return res;
  },
  check: async () => true,
};

export const Vibration = {
  vibrate: (_pattern?: any, _repeat?: boolean) => {},
  cancel: () => {},
};

export const NativeModules = {};

export class NativeEventEmitter {
  addListener() {
    return { remove: () => {} };
  }
  removeAllListeners() {}
  emit() {}
}

export default {
  Platform,
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Pressable,
  Image,
  ActivityIndicator,
  Modal,
  ScrollView,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Alert,
  Linking,
  Share,
  Vibration,
  NativeModules,
  NativeEventEmitter,
};
