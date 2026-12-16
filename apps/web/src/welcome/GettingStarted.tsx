import { toFaDigits } from '@kelid/core';
import { Icon, Logo, Segmented } from '@kelid/ui';
import { usePrefsContext } from '../App';
import { callName, type TextSize, type ThemePref } from '../prefs';
import { WelcomeHero } from './WelcomeHero';

export function SignupWelcome() {
  const { userName, officeName, theme, setTheme, textSize, setTextSize, setWelcomed } = usePrefsContext();
  const name = toFaDigits(callName(userName));
  const office = toFaDigits(officeName.trim());

  return (
    <main className="wl cont" aria-labelledby="signup-welcome">
      <WelcomeHero office={office} />
      <div className="wl-ready">
        <div className="wl-ready-inner enter">
          <div aria-hidden="true">
            <Logo size={56} className="pop-in" />
          </div>
          <h1 id="signup-welcome">
            {name && (
              <span>
                <bdi>{name}</bdi>
                {name.includes(' ') ? '' : ' جان'}،{' '}
              </span>
            )}
            به بوملک خوش اومدی!
          </h1>
          <p>
            {office ? (
              <>
                «<bdi>{office}</bdi>»
              </>
            ) : (
              'دفترت'
            )}{' '}
            آماده‌ست.
          </p>
          <div className="wl-ready-options">
            <b>تم برنامه</b>
            <Segmented<ThemePref>
              label="تم برنامه"
              value={theme}
              onChange={setTheme}
              options={[
                {
                  value: 'auto',
                  label: (
                    <>
                      <Icon name="pc" size="s" />
                      خودکار
                    </>
                  ),
                },
                {
                  value: 'light',
                  label: (
                    <>
                      <Icon name="today" size="s" />
                      روشن
                    </>
                  ),
                },
                {
                  value: 'dark',
                  label: (
                    <>
                      <Icon name="moon" size="s" />
                      تیره
                    </>
                  ),
                },
              ]}
            />
            <b>اندازه نوشته</b>
            <Segmented<TextSize>
              className="wl-ready-sizes"
              label="اندازه نوشته"
              value={textSize}
              onChange={setTextSize}
              options={[
                { value: 0, label: 'معمولی' },
                { value: 1, label: 'درشت' },
                { value: 2, label: 'خیلی درشت' },
              ]}
            />
          </div>
          <button type="button" className="btn btn-p btn-lg btn-w" onClick={() => setWelcomed(true)}>
            ورود به بوملک
            <Icon name="chl" size="s" />
          </button>
        </div>
      </div>
    </main>
  );
}
