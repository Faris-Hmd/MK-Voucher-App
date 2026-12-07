import 'react-native-url-polyfill/auto';
import React from 'react';
import { registerRootComponent } from 'expo';
import { Text, TextInput, StyleSheet } from 'react-native';

const ARABIC_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

const hasArabicText = (node: any): boolean => {
  if (typeof node === 'string') return ARABIC_REGEX.test(node);
  if (Array.isArray(node)) return node.some(hasArabicText);
  if (React.isValidElement(node)) {
    return hasArabicText((node.props as any)?.children);
  }
  return false;
};

const resolveStylesWithFont = (style: any, isArabic: boolean): any => {
  const prefix = isArabic ? 'Cairo' : 'Nunito';

  if (!style) {
    return { fontFamily: `${prefix}-Regular` };
  }

  const flattened = StyleSheet.flatten(style) || {};
  const existingFamily = flattened.fontFamily;
  if (existingFamily && existingFamily !== 'System' && existingFamily !== 'normal') {
    if (isArabic && existingFamily.startsWith('Nunito-')) {
      const cairoFamily = existingFamily.replace(/^Nunito-/, 'Cairo-');
      if (Array.isArray(style)) {
        return [...style, { fontFamily: cairoFamily }];
      }
      return [style, { fontFamily: cairoFamily }];
    }
    return style;
  }

  let font = `${prefix}-Regular`;
  const weight = flattened.fontWeight;
  if (weight === '800' || weight === '900') {
    font = `${prefix}-ExtraBold`;
  } else if (weight === 'bold' || weight === '700') {
    font = `${prefix}-Bold`;
  } else if (weight === '600') {
    font = `${prefix}-SemiBold`;
  } else if (weight === '500') {
    font = `${prefix}-Medium`;
  }

  if (Array.isArray(style)) {
    return [...style, { fontFamily: font, fontWeight: 'normal' }];
  }
  return [style, { fontFamily: font, fontWeight: 'normal' }];
};

const ReactNative = require('react-native');

// Wrap Text component globally
const OriginalText = ReactNative.Text;
const CustomText = React.forwardRef((props: any, ref: any) => {
  const isArabic = hasArabicText(props.children);
  const newStyle = resolveStylesWithFont(props.style, isArabic);
  return React.createElement(OriginalText, { ...props, style: newStyle, ref });
});
Object.assign(CustomText, OriginalText);
try {
  Object.defineProperty(ReactNative, 'Text', {
    get: () => CustomText,
    configurable: true
  });
} catch (e) {
  console.warn("Failed to redefine Text getter, falling back to direct assignment:", e);
  ReactNative.Text = CustomText;
}

// Wrap TextInput component globally
const OriginalTextInput = ReactNative.TextInput;
const CustomTextInput = React.forwardRef((props: any, ref: any) => {
  const isArabic = hasArabicText(props.value ?? props.defaultValue ?? props.placeholder);
  const newStyle = resolveStylesWithFont(props.style, isArabic);
  return React.createElement(OriginalTextInput, { ...props, style: newStyle, ref });
});
Object.assign(CustomTextInput, OriginalTextInput);
try {
  Object.defineProperty(ReactNative, 'TextInput', {
    get: () => CustomTextInput,
    configurable: true
  });
} catch (e) {
  console.warn("Failed to redefine TextInput getter, falling back to direct assignment:", e);
  ReactNative.TextInput = CustomTextInput;
}

const App = require('./App').default;

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
