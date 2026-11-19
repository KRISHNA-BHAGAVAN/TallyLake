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

export const Alert = {
  alert: () => {},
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
  Modal,
  ScrollView,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Alert,
  NativeModules,
  NativeEventEmitter,
};
