import { useEffect, useSyncExternalStore } from 'react';
import { Animated, Keyboard, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { closeMessage, currentMessage, subscribeMessages, type Message } from './messages';
import { Tap, useMotionValue } from './motion';
import { radius, useColors } from './theme';
import { Icon, T } from './ui';

export function MessageHost() {
  const message = useSyncExternalStore(subscribeMessages, currentMessage);
  if (!message) return null;
  return (
    <Modal transparent visible animationType="none" onRequestClose={() => void closeMessage(message)}>
      <MessageCard message={message} />
    </Modal>
  );
}

/** همان پنجرهٔ تأیید نسخهٔ اصلی؛ لمس بیرون فقط انصراف است. */
function MessageCard({ message }: { message: Message }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const pop = useMotionValue(1, 180, 0);
  const danger = message.tone === 'danger';
  const warn = message.tone === 'warning';
  const ink = danger ? c.bad : warn ? c.warn : c.priText;
  const tint = danger ? c.badTint : warn ? c.warnTint : c.priTint;
  const cancel = () => void closeMessage(message);
  useEffect(() => Keyboard.dismiss(), [message]);
  return (
    <Animated.View
      accessibilityViewIsModal
      onAccessibilityEscape={cancel}
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 20,
        paddingVertical: Math.max(24, insets.top, insets.bottom),
        opacity: pop,
      }}
    >
      <Pressable accessible={false} onPress={cancel} style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)' }} />
      <Animated.View
        style={{
          width: '100%',
          maxWidth: 420,
          maxHeight: '100%',
          backgroundColor: c.paper,
          borderRadius: radius.l,
          borderColor: c.line,
          borderWidth: 1,
          overflow: 'hidden',
          transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] }) }],
        }}
      >
        <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22, paddingTop: 26, alignItems: 'center', gap: 10 }}>
          <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: tint, alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
            <Icon name={message.tone === 'success' ? 'check' : danger || warn ? 'warn' : 'bell'} size={26} color={ink} />
          </View>
          <T w="bold" size={19} accessibilityRole="header" style={{ textAlign: 'center' }}>
            {message.title}
          </T>
          {!!message.detail && (
            <T color={c.mute} style={{ textAlign: 'center', lineHeight: 26 }}>
              {message.detail}
            </T>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, width: '100%', marginTop: 10 }}>
            {message.buttons.map((button) => {
              const destructive = button.style === 'destructive';
              const secondary = button.style === 'cancel';
              return (
                <Tap
                  key={button.text}
                  onPress={() => void closeMessage(message, button)}
                  accessibilityRole="button"
                  style={({ pressed }) => ({
                    flexGrow: 1,
                    flexBasis: 126,
                    minHeight: 50,
                    padding: 10,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 12,
                    backgroundColor: destructive ? c.bad : secondary ? c.sunk : c.pri,
                    opacity: pressed ? 0.82 : 1,
                  })}
                >
                  <T w="semibold" size={16} color={destructive ? c.paper : secondary ? c.ink2 : c.priInk} style={{ textAlign: 'center' }}>
                    {button.text}
                  </T>
                </Tap>
              );
            })}
          </View>
        </ScrollView>
      </Animated.View>
    </Animated.View>
  );
}
