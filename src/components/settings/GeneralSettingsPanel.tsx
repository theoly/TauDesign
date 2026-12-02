import React from 'react';
import { LanguageSwitcher } from '../common/LanguageSwitcher';
import { useT } from '../../stores/useLocaleStore';
import { DefaultProjectPathSettings } from './DefaultProjectPathSettings';

/** App-wide settings (language + default project path). */
export function GeneralSettingsPanel() {
  const t = useT();
  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-host-primary">{t('settings.generalTitle')}</h2>
        <p className="mt-1 text-xs text-host-secondary leading-relaxed">{t('settings.generalIntro')}</p>
      </div>
      <LanguageSwitcher />
      <DefaultProjectPathSettings />
    </div>
  );
}
