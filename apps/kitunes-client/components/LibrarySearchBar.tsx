import FontAwesome from '@expo/vector-icons/FontAwesome';
import { TextInput, View } from 'react-native';
import { useColors } from '@/lib/useColors';
import StandardButton from './StandardButton';

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  onClear: () => void;
  placeholder?: string;
  className?: string;
};

export function LibrarySearchBar({ value, onChangeText, onClear, placeholder = 'Search…', className = '' }: Props) {
  const colors = useColors();
  return (
    <View className={`flex-row items-center px-3 py-2 gap-2 ${className}`}>
      <FontAwesome name="search" size={14} color={colors.iconSecondary} style={{ width: 16, textAlign: 'center' }} />
      <TextInput
        className="flex-1 text-base py-1 text-text"
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textDim}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="never"
      />
      {value.length > 0 && (
        <StandardButton
          icon={{ name: 'times-circle', size: 14, color: colors.iconSecondary }}
          onPress={onClear}
        />
      )}
    </View>
  );
}
