import { useState } from 'react';
import {
  changedClientFields,
  normalizePhone,
  toEnDigits,
  type Client,
  type ClientTemperature,
  type DealType,
  type NewClient,
  type PropertyKind,
} from '@kelid/core';

export type ClientFormState = {
  name: string;
  phone: string;
  deal: DealType;
  kinds: PropertyKind[];
  neighborhoods: string[];
  locations?: Client['need']['locations'];
  areaMin: string;
  areaMax: string;
  bedroomsMin: string;
  budget: string;
  rent: string;
  temperature: ClientTemperature;
  waiting: boolean;
  notes: string;
  private: boolean;
};

const numberOf = (text: string) => {
  const digits = toEnDigits(text).replace(/\D/g, '');
  return digits ? Number(digits) : undefined;
};

const amountOf = (text: string) => {
  const value = numberOf(text);
  return value && Number.isFinite(value) ? value : undefined;
};

function toClient(f: ClientFormState): NewClient {
  return {
    name: f.name.trim(),
    phone: normalizePhone(f.phone),
    temperature: f.temperature,
    waitingForNews: f.waiting,
    notes: f.notes.trim() || undefined,
    private: f.private,
    need: {
      deal: f.deal,
      kinds: f.kinds,
      neighborhoods: f.neighborhoods,
      ...(f.locations?.length ? { locations: f.locations } : {}),
      areaMin: numberOf(f.areaMin),
      areaMax: numberOf(f.areaMax),
      bedroomsMin: numberOf(f.bedroomsMin),
      budgetMax: amountOf(f.budget),
      rentMax: f.deal === 'rent' ? amountOf(f.rent) : undefined,
    },
  };
}

// با رسیدن تغییر همکار فقط مقدارهایی را نگه می‌داریم که خود کاربر مشغول ویرایششان است.
export function mergeClientForm(base: ClientFormState, draft: ClientFormState, remote: ClientFormState): ClientFormState {
  const merged = { ...remote };
  function copyEdit<K extends keyof ClientFormState>(key: K) {
    if (JSON.stringify(draft[key]) !== JSON.stringify(base[key])) merged[key] = draft[key];
  }
  for (const key of Object.keys(draft) as Array<keyof ClientFormState>) copyEdit(key);
  return merged;
}

// تغییر دیگری ممکن است بین آخرین نمایش فرم و نوشتن در دیتابیس رسیده باشد.
export function clientSubmission(base: ClientFormState, draft: ClientFormState) {
  const input = toClient(draft);
  return { input, edited: changedClientFields(toClient(base), input) };
}

export function useClientForm(client: Client | undefined, toState: (c?: Client) => ClientFormState) {
  const [base, setBase] = useState(() => ({ client, fields: toState(client) }));
  const [f, setF] = useState(base.fields);
  if (client !== base.client) {
    const fields = toState(client);
    setBase({ client, fields });
    setF(mergeClientForm(base.fields, f, fields));
  }

  function submission(neighborhoods = f.neighborhoods) {
    return clientSubmission(base.fields, { ...f, neighborhoods });
  }

  return { f, setF, submission, dirty: JSON.stringify(f) !== JSON.stringify(base.fields) };
}
