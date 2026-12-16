import { SectionSkeleton } from '../../../../src/Skeleton';
import { useFieldFocus } from '../../../../src/useFieldFocus';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { showMessage } from '../../../../src/messages';
import { shareText } from '../../../../src/actions';
import { router } from 'expo-router';
import { toFaDigits } from '@kelid/core';
import { useAuth } from '../../../../src/auth/AuthContext';
import { authApi, errorText, phoneDigits, type Role } from '../../../../src/auth/api';
import { useRemote } from '../../../../src/auth/useRemote';
import { Field, Group, SwitchRow } from '../../../../src/form';
import { Screen } from '../../../../src/Screen';
import { useToast } from '../../../../src/Toast';
import { Button, Card, Empty, SectionTitle, Segmented, T } from '../../../../src/ui';
import { useColors } from '../../../../src/theme';

const ROLES: Array<{ value: Role; label: string }> = [
  { value: 'agent', label: 'مشاور' },
  { value: 'manager', label: 'مدیر' },
];

/** متنی که مدیر برای همکار تازه می‌فرستد؛ دعوت خودش پیامک نمی‌فرستد (مثل وب). */
const inviteText = (name: string, phone: string, office: string) =>
  `سلام ${name}، شما را به دفتر «${office}» در بوملک دعوت کرده‌ام. بوملک را باز کنید، «ورود با کد پیامکی» را بزنید و با شماره ${toFaDigits(phone)} وارد شوید.`;

/** همکاران دفتر (TeamSection وب): نقش، دیدن شمارهٔ مالک، برداشتن، و دعوت تازه. فقط برای مدیر. */
export default function TeamScreen() {
  const c = useColors();
  const toast = useToast();
  const { session, withToken } = useAuth();
  const { data, error, reload } = useRemote(useCallback((t: string) => authApi.team(t), []));
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role>('agent');
  const [see, setSee] = useState(false);
  const [busy, setBusy] = useState(false);
  const { scrollRef, field, focus } = useFieldFocus<'name' | 'phone'>();
  const [nameError, setNameError] = useState('');
  const [formError, setFormError] = useState('');
  const me = session?.user.id;
  const office = session?.office.name ?? '';

  const run = (fn: (t: string) => Promise<void>, done?: string) =>
    withToken(fn).then(
      () => {
        if (done) toast(done);
        void reload();
      },
      (e: unknown) => showMessage('انجام نشد', errorText(e)),
    );

  const invite = async () => {
    const p = phoneDigits(phone);
    const missing = !name.trim();
    const invalid = !/^09\d{9}$/.test(p);
    setNameError(missing ? 'نام همکار را بنویسید.' : '');
    setFormError(invalid ? 'شماره موبایل درست نیست؛ مثل ۰۹۱۲۳۴۵۶۷۸۹ بنویسید.' : '');
    if (missing) return focus('name');
    if (invalid) return focus('phone');
    setBusy(true);
    try {
      await withToken((t) => authApi.invite(t, { name: name.trim(), phone: p, role, seeOwnerPhones: role === 'manager' || see }));
      void reload();
      setName('');
      setPhone('');
      toast('دعوت ثبت شد');
      void shareText(inviteText(name.trim(), p, office));
    } catch (e) {
      setFormError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (session?.user.role === 'agent')
    return (
      <Screen stack title="همکاران">
        <Empty text="همکاران را مدیر دفتر اضافه یا کم می‌کند." />
      </Screen>
    );

  const used = data ? data.members.length + data.invites.length : 0;
  return (
    <Screen scrollRef={scrollRef} stack title="همکاران" sub={data ? `${toFaDigits(used)} از ${toFaDigits(data.seats)} جای دفتر پر است` : undefined}>
      {!data && !error && <SectionSkeleton kind="results" />}
      {error && <Empty text={error} />}
      {data && (
        <View style={{ gap: 8 }}>
          {data.members.map((m) => (
            <Card key={m.id} style={{ padding: 14, gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <T w="semibold">
                    {m.name}
                    {m.id === me ? ' (شما)' : ''}
                  </T>
                  <T size={13} color={c.mute}>
                    {toFaDigits(m.phone)}
                  </T>
                </View>
                {m.id !== me && (
                  <Button
                    kind="ghost"
                    title="برداشتن"
                    onPress={() =>
                      showMessage(`${m.name} از دفتر برداشته شود؟`, 'دیگر به فایل‌های دفتر دسترسی ندارد. فایل‌هایی که ثبت کرده می‌مانند.', [
                        { text: 'نه', style: 'cancel' },
                        { text: 'بردار', style: 'destructive', onPress: () => void run((t) => authApi.removeMember(t, m.id), `${m.name} برداشته شد`) },
                      ])
                    }
                  />
                )}
              </View>
              <Segmented<Role> value={m.role} options={ROLES} onChange={(r) => void run((t) => authApi.updateMember(t, m.id, { role: r }))} />
              {m.role === 'agent' && (
                <SwitchRow
                  label="شماره مالک‌ها را ببیند"
                  value={m.seeOwnerPhones}
                  onChange={(v) => void run((t) => authApi.updateMember(t, m.id, { seeOwnerPhones: v }))}
                />
              )}
            </Card>
          ))}
        </View>
      )}

      {data && data.invites.length > 0 && (
        <View>
          <SectionTitle>دعوت‌های باز</SectionTitle>
          <View style={{ gap: 8 }}>
            {data.invites.map((i) => (
              <Card key={i.phone} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14 }}>
                <View style={{ flex: 1 }}>
                  <T w="semibold">{i.name}</T>
                  <T size={13} color={c.mute}>
                    {`${toFaDigits(i.phone)} · ${i.role === 'manager' ? 'مدیر' : 'مشاور'}`}
                  </T>
                </View>
                <Button kind="ghost" icon="send" title="فرستادن" onPress={() => void shareText(inviteText(i.name, i.phone, office))} />
                <Button kind="ghost" title="لغو" onPress={() => void run((t) => authApi.cancelInvite(t, i.phone), 'دعوت لغو شد')} />
              </Card>
            ))}
          </View>
        </View>
      )}

      {data && (
        <Card style={{ padding: 16, gap: 14 }}>
          <Group title="دعوت همکار تازه">
            {used >= data.seats ? (
              <View style={{ gap: 10 }}>
                <T color={c.ink2}>همه جاهای دفتر پر است. یک دعوت باز را لغو کنید، همکاری را بردارید یا اشتراک را بزرگ‌تر کنید.</T>
                <Button kind="ghost" icon="card" title="اشتراک" onPress={() => router.push('/plans')} />
              </View>
            ) : (
              <>
                <Field inputRef={field('name')} label="نام" value={name} onChange={(v) => { setName(v); setNameError(''); }} req error={nameError || undefined} />
                <Field inputRef={field('phone')} label="شماره موبایل" value={phone} onChange={(v) => { setPhone(phoneDigits(v)); setFormError(''); }} keyboard="phone-pad" hint="09123456789" req error={formError || undefined} />
                <Segmented<Role> value={role} options={ROLES} onChange={setRole} />
                {role === 'agent' && <SwitchRow label="شماره مالک‌ها را ببیند" value={see} onChange={setSee} />}
                <Button title={busy ? 'در حال ثبت…' : 'دعوت'} icon="plus" onPress={() => void invite()} disabled={busy} />
              </>
            )}
          </Group>
        </Card>
      )}
    </Screen>
  );
}
