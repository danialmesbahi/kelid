import { SectionSkeleton } from '../../../src/Skeleton';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { showMessage } from '../../../src/messages';
import { runAction } from '../../../src/actions';
import { router, type Href } from 'expo-router';
import Constants from 'expo-constants';
import { formatToman, MAX_RENT_RATE, toFaDigits, type KelidStore } from '@kelid/core';
import type { IconName } from '@kelid/ui/icons';
import { useQuery, useStore } from '../../../src/data';
import { useAuth } from '../../../src/auth/AuthContext';
import { Label, amountText, onlyAmount } from '../../../src/form';
import { syncNow, syncText, useSyncStatus } from '../../../src/sync';
import { useToast } from '../../../src/Toast';
import { Icon, Segmented, T } from '../../../src/ui';
import { font, setPrefs, useColors, usePrefs, type TextSize, type ThemePref } from '../../../src/theme';

type Tab = 'me' | 'office' | 'rules' | 'app';
const TABS: Array<{ value: Tab; label: string; icon: IconName }> = [
  { value: 'me', label: 'حساب من', icon: 'user' },
  { value: 'office', label: 'دفتر', icon: 'users' },
  { value: 'rules', label: 'قواعد کار', icon: 'deal' },
  { value: 'app', label: 'برنامه', icon: 'set' },
];
const hasSample = (s: KelidStore) => s.hasSampleData();
// بخش باز تنظیمات تا بسته شدن برنامه می‌ماند (?tab= وب)
let lastTab: Tab = 'me';

/** تنظیمات روی گوشی (SettingsPage وب): چهار بخش حساب من، دفتر، قواعد کار، برنامه؛ آیکون بالای نوشته. */
export default function Settings() {
  const c = useColors();
  const [tab, setTabState] = useState<Tab>(lastTab);
  const setTab = (t: Tab) => {
    lastTab = t;
    setTabState(t);
  };
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: c.paper }}
      contentContainerStyle={{ paddingTop: 26, paddingHorizontal: 16, paddingBottom: 32, gap: 22 }}
      keyboardShouldPersistTaps="handled"
    >
      <T size={24} w="bold" accessibilityRole="header" style={{ lineHeight: 34 }}>
        تنظیمات
      </T>
      <View style={{ marginTop: -4, marginBottom: -2 }}>
        <Segmented<Tab> stack value={tab} onChange={setTab} options={TABS} />
      </View>
      <View style={{ gap: 26 }} accessibilityRole="none">
        {tab === 'me' && <MeTab />}
        {tab === 'office' && <OfficeTab />}
        {tab === 'rules' && <RulesTab />}
        {tab === 'app' && <AppTab />}
      </View>
    </ScrollView>
  );
}

function SCard({ title, sub, children, gap = 14 }: { title?: string; sub?: string; children: ReactNode; gap?: number }) {
  const c = useColors();
  return (
    <View style={{ padding: 24, gap, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper }}>
      {!!title && (
        <View style={{ gap: 4 }}>
          <T size={17} w="bold" accessibilityRole="header" style={{ lineHeight: 26 }}>
            {title}
          </T>
          {!!sub && (
            <T size={14} color={c.mute} style={{ lineHeight: 25 }}>
              {sub}
            </T>
          )}
        </View>
      )}
      {children}
    </View>
  );
}

function Input({
  label,
  value,
  onChange,
  onDone,
  hint,
  note,
  readOnly,
  numeric,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onDone?: () => void;
  hint?: string;
  note?: string;
  readOnly?: boolean;
  numeric?: boolean;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 7 }}>
      <Label text={label} />
      <TextInput
        value={value}
        onChangeText={onChange}
        onBlur={onDone}
        onSubmitEditing={onDone}
        editable={!readOnly}
        keyboardType={numeric ? 'number-pad' : 'default'}
        returnKeyType="done"
        placeholder={hint}
        placeholderTextColor={c.faint}
        accessibilityLabel={label}
        style={{
          height: 50,
          paddingHorizontal: 14,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: c.line2,
          backgroundColor: readOnly ? c.sunk : c.paper,
          color: readOnly ? c.ink2 : c.ink,
          fontFamily: font.regular,
          fontSize: 16,
          textAlign: 'right',
        }}
      />
      {!!note && (
        <T size={12.5} color={c.mute} style={{ lineHeight: 21 }}>
          {note}
        </T>
      )}
    </View>
  );
}

function SmallBtn({ label, icon, onPress, primary, disabled }: { label: string; icon?: IconName; onPress: () => void; primary?: boolean; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => ({
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 18,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: primary ? c.pri : c.line2,
        backgroundColor: primary ? c.pri : pressed ? c.sunk : c.paper,
        opacity: disabled ? 0.5 : pressed && primary ? 0.85 : 1,
      })}
    >
      {icon && <Icon name={icon} size={16} color={primary ? c.priInk : c.ink} />}
      <T size={15} w="semibold" color={primary ? c.priInk : c.ink}>
        {label}
      </T>
    </Pressable>
  );
}

/** ردیف نرم با نوشته و دکمه (soft وب) */
function SoftRow({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper2 }}>
      <View>
        <T w="semibold" style={{ lineHeight: 24 }}>
          {title}
        </T>
        <T size={12.5} color={c.mute} style={{ lineHeight: 20 }}>
          {sub}
        </T>
      </View>
      {children}
    </View>
  );
}

/** حساب من: نام، حساب بوملک (رمز، همگام‌سازی، دستگاه‌ها) و خروج. */
function MeTab() {
  const c = useColors();
  const toast = useToast();
  const { status, session, saveProfile, signOut } = useAuth();
  const sync = useSyncStatus();
  const prefs = usePrefs();
  const [name, setName] = useState(session?.user.name ?? prefs.userName);

  if (status !== 'signedIn' || !session)
    return (
      <SCard title="نام شما">
        <Input
          label="نامی که همکاران و مشتری‌ها می‌بینند"
          value={name}
          onChange={setName}
          hint="مثلاً علی رضایی"
          onDone={() => setPrefs({ userName: name.trim() })}
        />
      </SCard>
    );

  const st = sync && syncText(sync);
  const tone = st && { ok: c.ok, busy: c.priText, warn: c.warn, bad: c.bad }[st.tone];
  const askSignOut = () =>
    showMessage('از حساب خارج می‌شوید؟', 'این گوشی از حساب بوملک بیرون می‌رود. برای دیدن فایل‌ها دوباره باید وارد شوید.', [
      { text: 'انصراف', style: 'cancel' },
      { text: 'خروج', style: 'destructive', onPress: () => void signOut() },
    ]);
  const link = (label: string, sub: string, icon: IconName, to: Href) => (
    <Pressable
      onPress={() => router.push(to)}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: pressed ? c.sunk : c.paper2,
      })}
    >
      <Icon name={icon} color={c.ink2} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semibold" style={{ lineHeight: 24 }}>
          {label}
        </T>
        <T size={12.5} color={c.mute}>
          {sub}
        </T>
      </View>
      <Icon name="chl" size={16} color={c.mute} />
    </Pressable>
  );

  return (
    <>
      <SCard title="نام شما">
        <Input
          label="نامی که همکاران و مشتری‌ها می‌بینند"
          value={name}
          onChange={setName}
          hint="مثلاً علی رضایی"
          onDone={() =>
            name.trim() && name.trim() !== session.user.name && saveProfile({ name: name.trim() }).catch(() => toast('ذخیره نشد؛ اینترنت را بررسی کنید'))
          }
        />
      </SCard>

      <SCard gap={18}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sunk }}>
            <T size={20} w="bold">
              {session.user.name.charAt(0) || '؟'}
            </T>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T size={17} w="bold" numberOfLines={1}>
              {session.user.name || 'حساب شما'}
            </T>
            <T size={14} color={c.mute} numberOfLines={1}>
              {`${toFaDigits(session.user.phone)} · ${session.office.name}`}
            </T>
          </View>
        </View>
        {session.user.role !== 'agent' && link('ارتقای اشتراک', 'مقایسه پلاس و پرو', 'card', '/plans')}
        {link('رمز عبور', session.user.hasPassword ? 'عوض کردن رمز ورود' : 'گذاشتن رمز برای ورود بی‌پیامک', 'lock', '/account/password')}
        {st && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: c.line,
              backgroundColor: c.paper2,
            }}
          >
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tone ?? c.faint }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="semibold" style={{ lineHeight: 24 }}>
                {st.label}
              </T>
              <T size={12.5} color={c.mute} style={{ lineHeight: 20 }}>
                تغییرها خودکار بین دستگاه‌های دفتر جابه‌جا می‌شوند؛ بدون اینترنت هم کار کنید.
              </T>
            </View>
            <SmallBtn label="همگام‌سازی" icon="sync" onPress={syncNow} />
          </View>
        )}
        {link('دستگاه‌هایی که وارد شده‌اند', 'دیدن و بیرون کردن دستگاه‌ها', 'mobile', '/account/devices')}
      </SCard>

      <View style={{ alignItems: 'flex-start', padding: 16, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper }}>
        <SmallBtn label="خروج از حساب" icon="out" onPress={askSignOut} />
      </View>
    </>
  );
}

/** دفتر: نام و شهر دفتر (فقط مدیر عوضش می‌کند) و همکاران. */
function OfficeTab() {
  const toast = useToast();
  const { status, session, saveProfile } = useAuth();
  const manager = !!session && session.user.role !== 'agent';
  const prefs = usePrefs();
  const [office, setOffice] = useState(session?.office.name ?? prefs.officeName);
  const [city, setCity] = useState(session?.office.city ?? prefs.city);
  const save = (patch: { officeName?: string; city?: string }) => saveProfile(patch).catch(() => toast('ذخیره نشد؛ اینترنت را بررسی کنید'));

  if (status !== 'signedIn' || !session)
    return (
      <SCard title="دفتر">
        <Input label="نام دفتر" value={office} onChange={setOffice} hint="مثلاً املاک پارسا" onDone={() => setPrefs({ officeName: office.trim() })} />
        <Input
          label="شهر دفتر"
          value={city}
          onChange={setCity}
          hint="مثلاً تهران"
          note="محله و خیابان پیشنهادی فایل‌ها از این شهر می‌آید."
          onDone={() => setPrefs({ city: city.trim() })}
        />
      </SCard>
    );

  return (
    <>
      <SCard title="دفتر">
        <Input
          label="نام دفتر"
          value={office}
          onChange={setOffice}
          hint="مثلاً املاک پارسا"
          readOnly={!manager}
          note={manager ? undefined : 'نام دفتر را مدیر دفتر عوض می‌کند.'}
          onDone={() => manager && office.trim() && office.trim() !== session.office.name && save({ officeName: office.trim() })}
        />
        <Input
          label="شهر دفتر"
          value={city}
          onChange={setCity}
          hint="مثلاً تهران"
          readOnly={!manager}
          note={manager ? 'محله و خیابان پیشنهادی فایل‌ها از این شهر می‌آید.' : 'شهر دفتر را مدیر دفتر عوض می‌کند.'}
          onDone={() => manager && city.trim() && city.trim() !== (session.office.city ?? '') && save({ city: city.trim() })}
        />
      </SCard>

      {manager && (
        <SCard title="همکاران دفتر" sub="دعوت همکار، نقش‌ها و دسترسی به شماره مالک.">
          <View style={{ alignSelf: 'flex-start' }}>
            <SmallBtn label="مدیریت همکاران" icon="users" onPress={() => router.push('/account/team')} />
          </View>
        </SCard>
      )}
    </>
  );
}

function RulesTab() {
  const c = useColors();
  const toast = useToast();
  const { status, session, saveProfile } = useAuth();
  const signedIn = status === 'signedIn' && !!session;
  const canEdit = !signedIn || session.user.role !== 'agent';
  const rate = session?.office.rentRate ?? 0;
  const [draft, setDraft] = useState(amountText(rate || undefined));
  const n = Number(draft.replace(/\D/g, ''));
  const save = () => {
    if (!canEdit || !n || n > MAX_RENT_RATE || n === rate) return setDraft(amountText(rate || undefined));
    if (signedIn) saveProfile({ rentRate: n }).catch(() => toast('ذخیره نشد؛ اینترنت را بررسی کنید'));
  };
  return (
    <SCard title="تبدیل رهن و اجاره" sub="درصد تطبیق مشتری و فایل و تبدیل فایل‌های رهن کامل با این نرخ حساب می‌شود.">
      <Input
        label="اجاره هر ۱۰۰ میلیون رهن"
        value={canEdit ? draft : amountText(rate || undefined)}
        onChange={(v) => setDraft(onlyAmount(v))}
        onDone={save}
        readOnly={!canEdit}
        numeric
        hint="به تومان"
        note={`${n ? `${formatToman(n)} تومان در ماه (${toFaDigits(Math.round((n / 1_000_000) * 100) / 100)}٪)؛ ` : ''}${
          canEdit ? 'فایل رهن کامل «قابل تبدیل» با همین نرخ به رهن و اجاره حساب می‌شود.' : 'این نرخ را مدیر دفتر عوض می‌کند.'
        }`}
      />
      {!signedIn && (
        <T size={12.5} color={c.mute}>
          بدون حساب، نرخ پیش‌فرض بوملک به کار می‌رود.
        </T>
      )}
    </SCard>
  );
}

function AppTab() {
  const c = useColors();
  const store = useStore();
  const toast = useToast();
  const { status } = useAuth();
  const prefs = usePrefs();
  const sample = useQuery('has-sample', hasSample);
  const clearSample = () =>
    showMessage('پاک کردن داده نمونه', 'فایل‌ها و مشتری‌های نمونه پاک می‌شوند. چیزهایی که خودتان ثبت کرده‌اید می‌ماند.', [
      { text: 'انصراف', style: 'cancel' },
      {
        text: 'بله، پاک شود',
        style: 'destructive',
        onPress: async () => {
          if (!(await runAction(() => store.clearSampleData(), 'داده‌های نمونه پاک نشدند'))) return;
          toast('داده نمونه پاک شد؛ فایل‌های خودتان سر جایشان هستند');
        },
      },
    ]);
  return (
    <>
      <SCard title="ظاهر">
        <View style={{ gap: 16 }}>
          <T w="semibold">پوسته</T>
          <Segmented<ThemePref>
            stack
            value={prefs.theme}
            onChange={(theme) => setPrefs({ theme })}
            options={[
              { value: 'light', label: 'روشن', icon: 'today' },
              { value: 'dark', label: 'تیره', icon: 'moon' },
              // «خودکار» تا گزینه روی گوشی دو خط نشود (set-short وب)
              { value: 'auto', label: 'خودکار', icon: 'pc' },
            ]}
          />
        </View>
        <View style={{ gap: 16 }}>
          <T w="semibold">اندازه نوشته</T>
          {/* همان حرف در سه اندازه؛ پیش از خواندن هم پیداست کدام درشت‌تر است */}
          <Segmented<string>
            stack
            value={String(prefs.textSize)}
            onChange={(v) => setPrefs({ textSize: Number(v) as TextSize })}
            options={[
              { value: '0', label: 'معمولی', icon: 'type', iconSize: 16 },
              { value: '1', label: 'درشت', icon: 'type', iconSize: 20 },
              { value: '2', label: 'خیلی درشت', icon: 'type', iconSize: 24 },
            ]}
          />
        </View>
      </SCard>

      <SCard gap={16}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 16 }}>
          <View style={{ width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.priTint }}>
            <Icon name="shield" size={24} color={c.priText} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T size={17} w="bold" style={{ lineHeight: 26 }}>
              محل ذخیره اطلاعات: روی همین گوشی
            </T>
            <T size={14} color={c.mute} style={{ lineHeight: 25 }}>
              {status === 'signedIn'
                ? 'اطلاعات روی همین گوشی نگه داشته می‌شود و بدون اینترنت هم در دسترس است؛ با اینترنت با دستگاه‌های دیگر دفتر همگام می‌شود.'
                : 'همه‌چیز در حافظه گوشی ذخیره می‌شود و بدون اینترنت هم کار می‌کند.'}
            </T>
          </View>
        </View>
        {sample === undefined && <SectionSkeleton kind="block" />}
        {sample && (
          <SoftRow title="داده نمونه" sub="فایل‌ها و مشتری‌های نمونه برای آشنایی با برنامه‌اند. وقتی آماده‌اید، پاکشان کنید.">
            <View style={{ alignSelf: 'flex-start' }}>
              <SmallBtn label="پاک کردن داده نمونه" onPress={clearSample} />
            </View>
          </SoftRow>
        )}
      </SCard>

      <SCard title="درباره برنامه">
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T style={{ flex: 1 }}>بوملک برای iOS</T>
          <T size={14} color={c.mute}>
            {`نسخه ${toFaDigits(Constants.expoConfig?.version ?? '')}`}
          </T>
        </View>
      </SCard>
    </>
  );
}
