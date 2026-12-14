import type { ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { PageBack, PageHead } from './shell';
import { useColors } from './theme';

/**
 * قاب هر صفحه زیر نوار بالا: «برگشت» (اگر از جای دیگری آمده‌ایم)، سرصفحه و محتوای قابل پیمایش.
 * `flush`: محتوا تا لبه می‌آید (فهرست‌های تمام‌عرض وب)؛ وگرنه ۱۶ فاصله از کنار.
 */
export function Screen({
  title,
  eyebrow,
  sub,
  action,
  children,
  flush = false,
  gap = 16,
  contentStyle,
  headGap,
}: {
  /** فاصلهٔ سطرهای سرصفحه (dl-hd وب ۴ است) */
  headGap?: number;
  title: string;
  eyebrow?: string;
  sub?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  gap?: number;
  contentStyle?: StyleProp<ViewStyle>;
  /** سازگاری با صفحه‌های قدیمی؛ دیگر اثری ندارد */
  stack?: boolean;
}) {
  const c = useColors();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.paper }} contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <PageBack />
      <PageHead eyebrow={eyebrow} title={title} sub={sub} action={action} gap={headGap} />
      <View style={[{ paddingHorizontal: flush ? 0 : 16, gap }, contentStyle]}>{children}</View>
    </ScrollView>
  );
}
