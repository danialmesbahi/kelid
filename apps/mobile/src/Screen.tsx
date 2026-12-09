import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from './ui';
import { useColors } from './theme';

/** قاب صفحه‌های تب: عنوان بزرگ و محتوای قابل پیمایش. */
/** `stack`: صفحه‌ای که با سربرگ برگشت باز شده؛ فاصلهٔ بالای امن را خود سربرگ دارد. */
export function Screen({
  title,
  sub,
  action,
  children,
  stack = false,
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
  children: ReactNode;
  stack?: boolean;
}) {
  const c = useColors();
  const top = useSafeAreaInsets().top;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ paddingTop: stack ? 4 : top + 12, paddingHorizontal: 16, paddingBottom: 32, gap: 22 }}
    >
      <Header title={title} sub={sub} action={action} />
      {children}
    </ScrollView>
  );
}

export function Header({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
      <View style={{ flex: 1 }}>
        {sub && (
          <T size={14} color={c.mute}>
            {sub}
          </T>
        )}
        <T w="bold" size={28} style={{ lineHeight: 40 }}>
          {title}
        </T>
      </View>
      {action}
    </View>
  );
}
