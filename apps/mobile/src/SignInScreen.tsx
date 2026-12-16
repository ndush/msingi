import { kenyanPhone, otpVerifySchema, pin as pinSchema, toE164, type MessageKey, type TokenPair } from '@msingi/shared';
import { useContext, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiRequestError, login, post, saveSession } from './api';
import { NetworkError } from './sync/engine';
import { LocaleContext, useT } from './i18n';
import { StackedLogo } from './Logo';
import { theme } from './theme';

type Step = 'pin' | 'requestCode' | 'verifyCode';

/** One task per screen: sign in with phone + PIN, or first-time setup by SMS code. */
export function SignInScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const t = useT();
  const { locale, setLocale } = useContext(LocaleContext);
  const [step, setStep] = useState<Step>('pin');
  const [phone, setPhone] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      const key = (err instanceof ApiRequestError ? `error.${err.body.code}` : err instanceof NetworkError ? 'error.offline' : 'error.internal_error') as MessageKey;
      setError(t(key));
    } finally {
      setBusy(false);
    }
  };

  const submit = () =>
    run(async () => {
      const parsedPhone = kenyanPhone.safeParse(phone);
      if (!parsedPhone.success) return setError(parsedPhone.error.issues[0]?.message ?? '');
      if (step === 'requestCode') {
        await post('/auth/otp', { phone: toE164(parsedPhone.data) });
        return setStep('verifyCode');
      }
      if (step === 'verifyCode') {
        const input = otpVerifySchema.safeParse({ phone: parsedPhone.data, code, newPin: secret });
        if (!input.success) return setError(input.error.issues[0]?.message ?? '');
        // Spring's OtpVerify: the new PIN goes in `pin`, set on first sign-in.
        await saveSession(await post<TokenPair>('/auth/otp/verify', { phone: toE164(input.data.phone), code: input.data.code, pin: input.data.newPin }));
        return onSignedIn();
      }
      const parsedPin = pinSchema.safeParse(secret);
      if (!parsedPin.success) return setError(parsedPin.error.issues[0]?.message ?? '');
      await saveSession(await login(parsedPhone.data, parsedPin.data));
      onSignedIn();
    });

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.hero}>
        <StackedLogo height={120} />
      </View>
      <View style={styles.form}>
        <Text style={styles.label}>{t('auth.phone')}</Text>
        <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="0712 345 678" accessibilityLabel={t('auth.phone')} />
        {step === 'verifyCode' && (
          <>
            <Text style={styles.label}>{t('auth.smsCode')}</Text>
            <TextInput style={styles.input} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoComplete="sms-otp" accessibilityLabel={t('auth.smsCode')} />
          </>
        )}
        {step !== 'requestCode' && (
          <>
            <Text style={styles.label}>{t('auth.pin')}</Text>
            <TextInput style={styles.input} value={secret} onChangeText={setSecret} keyboardType="number-pad" secureTextEntry maxLength={6} accessibilityLabel={t('auth.pin')} />
          </>
        )}
        {error && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
        <Pressable style={({ pressed }) => [styles.primary, pressed && { backgroundColor: theme.colors.actionHover }]} onPress={submit} disabled={busy} accessibilityRole="button">
          {busy ? <ActivityIndicator color={theme.colors.onAction} /> : <Text style={styles.primaryText}>{t('auth.signIn')}</Text>}
        </Pressable>
        <Pressable style={styles.link} onPress={() => setStep(step === 'pin' ? 'requestCode' : 'pin')} accessibilityRole="button">
          <Text style={styles.linkText}>{step === 'pin' ? `${t('auth.smsCode')} →` : `← ${t('auth.pin')}`}</Text>
        </Pressable>
        <Pressable style={styles.link} onPress={() => setLocale(locale === 'en' ? 'sw' : 'en')} accessibilityRole="button" accessibilityLabel={t('auth.language')}>
          <Text style={styles.linkText}>{locale === 'en' ? 'Kiswahili' : 'English'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.surface },
  hero: { backgroundColor: theme.brand.charcoal, alignItems: 'center', paddingTop: 72, paddingBottom: 32 },
  form: { padding: theme.space[6], gap: theme.space[2] },
  label: { fontFamily: theme.font.bodyBold, fontSize: theme.font.size.lg, color: theme.colors.text, marginTop: theme.space[3] },
  input: {
    minHeight: theme.touch,
    borderWidth: 2,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[4],
    fontSize: theme.font.size.xl,
    fontFamily: theme.font.body,
    color: theme.colors.text,
  },
  error: { fontFamily: theme.font.body, fontSize: theme.font.size.lg, color: theme.status.delayed.textLight, marginTop: theme.space[2] },
  primary: { minHeight: theme.touch, backgroundColor: theme.colors.action, borderRadius: theme.radius.md, alignItems: 'center', justifyContent: 'center', marginTop: theme.space[6] },
  primaryText: { fontFamily: theme.font.heading, fontSize: theme.font.size.xl, color: theme.colors.onAction },
  link: { minHeight: theme.touch, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontFamily: theme.font.bodyBold, fontSize: theme.font.size.lg, color: theme.colors.text },
});
