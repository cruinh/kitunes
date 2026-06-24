import { FontAwesome } from "@expo/vector-icons"
import { GestureResponderEvent, OpaqueColorValue, Pressable, Text } from "react-native"

export interface StandardButtonProps {
    text?: string
    icon?: {
        name: React.ComponentProps<typeof FontAwesome>['name']
        size: number
        color: string | OpaqueColorValue | undefined
    }
    onPress?: ((event: GestureResponderEvent) => void) | null
    className?: string
    textClassName?: string
    hitSlop?: number
    disabled?: boolean
}

export default function StandardButton({ text = undefined, icon = undefined, onPress, className = "flex-row items-center gap-1.5 py-1.5", textClassName = "text-sm text-accent", hitSlop = 8, disabled = false }: StandardButtonProps) {
    const pressableClass = `${className}${disabled ? ' opacity-40' : ''}`

    return (
        <Pressable
            hitSlop={hitSlop}
            className={pressableClass}
            onPress={onPress}
            disabled={disabled}
        >
            {icon ?
                <FontAwesome name={icon.name} size={icon.size} color={icon.color} />
                : null}
            {text ?
                <Text className={textClassName}>{text}</Text>
                : null}
        </Pressable>
    )
}