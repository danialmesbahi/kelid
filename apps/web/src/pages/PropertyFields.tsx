import { PROPERTY_FIELDS, PROPERTY_GROUPS, detailLabel, detailOptions, kindLabel, type PropertyInputs, type PropertyKey, type PropertyKind } from '@kelid/core';
import { FieldError, onlyDecimal, onlyDigits } from '../layout/Field';
import { Select } from '../layout/Select';

export function PropertyFields({ kind, values, errors, onChange }: {
  kind: PropertyKind;
  values: PropertyInputs;
  errors: PropertyInputs;
  onChange: (values: PropertyInputs) => void;
}) {
  const { main, more } = PROPERTY_GROUPS[kind];
  const input = (key: PropertyKey) => {
    const field = PROPERTY_FIELDS[key];
    const label = detailLabel(key);
    const value = values[key] ?? '';
    const update = (v: string) => onChange({ ...values, [key]: v });
    if ('options' in field) {
      return (
        <div className="lbl" key={key}>
          <span>{label}</span>
          <Select label={label} value={value} options={detailOptions(field.options)} onChange={update} />
        </div>
      );
    }
    return (
      <label className="lbl" key={key}>
        {label}
        <input className="fld num" inputMode={field.unit ? 'decimal' : 'numeric'} value={value}
          onChange={(e) => update(field.unit ? onlyDecimal(e.target.value) : onlyDigits(e.target.value, 3))}
          aria-invalid={!!errors[key]} aria-describedby={errors[key] ? 'err-' + key : undefined} />
        <FieldError id={'err-' + key} text={errors[key]} />
      </label>
    );
  };
  return (
    <div className="property-fields" role="group" aria-label={`مشخصات ${kindLabel[kind]}`}>
      <div className="property-grid">{main.map(input)}</div>
      <details key={kind} className="property-more" open={more.some((key) => !!values[key])}>
        <summary className="sm sb">جزئیات بیشتر {kindLabel[kind]}</summary>
        <div className="property-grid">{more.map(input)}</div>
      </details>
    </div>
  );
}
