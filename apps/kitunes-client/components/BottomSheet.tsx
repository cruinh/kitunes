import { type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
  type DimensionValue,
} from 'react-native';

import { useColors } from '@/lib/useColors';
import StandardButton from './StandardButton';

type Props = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  maxHeight?: DimensionValue;
  gap?: number;
  keyboardAvoiding?: boolean;
  children: ReactNode;
};

export function BottomSheet({ visible, onClose, title, maxHeight, gap, keyboardAvoiding, children }: Props) {
  const colors = useColors();

  const content = (
    <>
      <Pressable className="absolute inset-0" onPress={onClose} />
      <View
        className="rounded-t-2xl pt-2 px-4 pb-8 bg-background-secondary"
        style={[
          maxHeight != null ? { maxHeight } : undefined,
          gap != null ? { gap } : undefined,
        ]}
      >
        <View className={`w-9 h-1 rounded-full self-center bg-icon-disabled ${title ? 'mb-3' : 'mb-1'}`} />
        {title != null && (
          <>
            <Text className="text-base font-semibold text-center pb-2 text-text">{title}</Text>
            <StandardButton
              icon={{ name: 'times', size: 18, color: colors.iconSecondary }}
              onPress={onClose}
              className="absolute top-4 right-4 p-1"
            />
          </>
        )}
        {children}
      </View>
    </>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {keyboardAvoiding ? (
        <KeyboardAvoidingView
          className="flex-1 justify-end"
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          {content}
        </KeyboardAvoidingView>
      ) : (
        <View className="flex-1 justify-end">{content}</View>
      )}
    </Modal>
  );
}
