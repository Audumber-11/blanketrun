import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, controlClass, describedBy } from '../../components/ui/Field';
import { AlertIcon } from '../../components/ui/Icons';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/States';
import { ApiError, api } from '../../lib/api';
import { cn } from '../../lib/cn';
import {
  CONDITIONS,
  CONDITION_LABELS,
  DONATION_STATUSES,
  DONATION_STATUS_LABELS,
  ITEM_TYPES,
  ITEM_TYPE_LABELS,
  MAX_QUANTITY,
} from '../../lib/labels';
import type { Donation, DonationCondition, DonationStatus, ItemType } from '../../lib/types';
import { ItemIcon } from './ItemIcon';

type FieldName =
  | 'itemType'
  | 'quantity'
  | 'condition'
  | 'collectionPoint'
  | 'donorName'
  | 'notes'
  | 'status';

type FieldErrors = Partial<Record<FieldName, string>>;

interface DonationFormModalProps {
  /** null creates a new donation; an existing donation is edited. */
  donation: Donation | null;
  onClose: () => void;
  onSaved: (donation: Donation, mode: 'created' | 'updated') => void;
}

const KNOWN_FIELDS: FieldName[] = [
  'itemType',
  'quantity',
  'condition',
  'collectionPoint',
  'donorName',
  'notes',
  'status',
];

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function DonationFormModal({ donation, onClose, onSaved }: DonationFormModalProps) {
  const editing = donation !== null;
  const committed = (donation?.reserved ?? 0) + (donation?.delivered ?? 0);

  const [itemType, setItemType] = useState<ItemType>(donation?.itemType ?? 'blanket');
  const [quantity, setQuantity] = useState(donation ? String(donation.quantity) : '');
  const [condition, setCondition] = useState<DonationCondition>(donation?.condition ?? 'new');
  const [collectionPoint, setCollectionPoint] = useState(donation?.collectionPoint ?? '');
  const [donorName, setDonorName] = useState(donation?.donorName ?? '');
  const [notes, setNotes] = useState(donation?.notes ?? '');
  const [status, setStatus] = useState<DonationStatus>(donation?.status ?? 'active');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    // Quick client checks for friendly feedback. The API validates everything again.
    const nextErrors: FieldErrors = {};
    const rawQuantity = quantity.trim();
    const parsedQuantity = Number(rawQuantity);
    if (
      rawQuantity === '' ||
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity < 1 ||
      parsedQuantity > MAX_QUANTITY
    ) {
      nextErrors.quantity = `Enter a whole number from 1 to ${MAX_QUANTITY.toLocaleString('en-US')}.`;
    } else if (editing && parsedQuantity < committed) {
      nextErrors.quantity = `Quantity cannot be lower than ${committed} (reserved plus delivered items).`;
    }
    if (collectionPoint.trim().length < 2) {
      nextErrors.collectionPoint = 'Add a collection point, for example "Maple Street Library".';
    }
    if (donorName.trim().length < 2) {
      nextErrors.donorName = 'Add the donor name or group.';
    }
    if (notes.trim().length > 500) {
      nextErrors.notes = 'Notes must be 500 characters or fewer.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setErrors({});
    try {
      if (donation) {
        const response = await api.updateDonation(donation.id, {
          quantity: parsedQuantity,
          condition,
          collectionPoint: collectionPoint.trim(),
          donorName: donorName.trim(),
          notes: notes.trim(),
          status,
          updatedAt: donation.updatedAt,
        });
        onSaved(response.donation, 'updated');
      } else {
        const response = await api.createDonation({
          itemType,
          quantity: parsedQuantity,
          condition,
          collectionPoint: collectionPoint.trim(),
          donorName: donorName.trim(),
          notes: notes.trim(),
        });
        onSaved(response.donation, 'created');
      }
    } catch (error) {
      if (error instanceof ApiError) {
        const details = error.details ?? {};
        const fieldErrors: FieldErrors = {};
        for (const field of KNOWN_FIELDS) {
          const value = details[field];
          if (typeof value === 'string') fieldErrors[field] = value;
        }
        if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors);
        setFormError(
          error.code === 'STALE_UPDATE'
            ? `${error.message} Close this dialog and open the donation again to load the latest version.`
            : error.message,
        );
      } else {
        setFormError('Something went wrong while saving. Please try again.');
      }
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={editing ? 'Edit donation' : 'Add a donation'}
      description={
        editing
          ? 'Update the count, condition or status. Stock totals adjust automatically.'
          : 'Tell us what you have collected and where volunteers can pick it up.'
      }
      onClose={onClose}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-6">
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-800"
          >
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{formError}</p>
          </div>
        )}

        <fieldset>
          <legend className="text-sm font-medium text-charcoal">Item type</legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ITEM_TYPES.map((type) => {
              const active = itemType === type;
              return (
                <label
                  key={type}
                  className={cn(
                    'relative flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-center text-[13px] font-medium transition',
                    'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-forest-700 has-[:focus-visible]:ring-offset-2',
                    active
                      ? 'border-forest-800 bg-forest-50 text-forest-900 shadow-[inset_0_0_0_1px_var(--color-forest-800)]'
                      : 'border-line bg-white text-ink-soft hover:border-forest-800/30 hover:text-forest-900',
                    editing && !active && 'opacity-45',
                    editing && 'cursor-not-allowed',
                  )}
                >
                  <input
                    type="radio"
                    name="itemType"
                    value={type}
                    checked={active}
                    disabled={editing}
                    onChange={() => setItemType(type)}
                    className="sr-only"
                  />
                  <ItemIcon type={type} className="h-6 w-6" />
                  {capitalized(ITEM_TYPE_LABELS[type].many)}
                </label>
              );
            })}
          </div>
          {editing && (
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              Item type cannot be changed after a donation is listed.
            </p>
          )}
        </fieldset>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id="quantity"
            label={editing ? 'Total quantity' : 'Quantity'}
            error={errors.quantity}
            hint={
              editing
                ? `Reserved plus delivered: ${committed}. The total cannot go below this.`
                : 'Whole items only, from 1 to 10,000.'
            }
          >
            <input
              id="quantity"
              name="quantity"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_QUANTITY}
              step={1}
              placeholder="e.g. 12"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              aria-invalid={Boolean(errors.quantity)}
              aria-describedby={describedBy('quantity', errors.quantity, 'hint')}
              className={controlClass(Boolean(errors.quantity))}
            />
          </Field>

          <Field id="condition" label="Condition" error={errors.condition}>
            <select
              id="condition"
              name="condition"
              value={condition}
              onChange={(event) => setCondition(event.target.value as DonationCondition)}
              aria-invalid={Boolean(errors.condition)}
              aria-describedby={describedBy('condition', errors.condition)}
              className={controlClass(Boolean(errors.condition))}
            >
              {CONDITIONS.map((value) => (
                <option key={value} value={value}>
                  {CONDITION_LABELS[value]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="collectionPoint" label="Collection point" error={errors.collectionPoint}>
            <input
              id="collectionPoint"
              name="collectionPoint"
              type="text"
              autoComplete="off"
              placeholder="e.g. Maple Street Library"
              value={collectionPoint}
              onChange={(event) => setCollectionPoint(event.target.value)}
              aria-invalid={Boolean(errors.collectionPoint)}
              aria-describedby={describedBy('collectionPoint', errors.collectionPoint)}
              className={controlClass(Boolean(errors.collectionPoint))}
            />
          </Field>

          <Field id="donorName" label="Donor name or group" error={errors.donorName}>
            <input
              id="donorName"
              name="donorName"
              type="text"
              autoComplete="organization"
              placeholder="e.g. Northside Knitters"
              value={donorName}
              onChange={(event) => setDonorName(event.target.value)}
              aria-invalid={Boolean(errors.donorName)}
              aria-describedby={describedBy('donorName', errors.donorName)}
              className={controlClass(Boolean(errors.donorName))}
            />
          </Field>
        </div>

        {editing && (
          <Field
            id="status"
            label="Listing status"
            error={errors.status}
            hint="Active listings can be reserved for requests. A listing with reserved items must stay active."
          >
            <select
              id="status"
              name="status"
              value={status}
              onChange={(event) => setStatus(event.target.value as DonationStatus)}
              aria-invalid={Boolean(errors.status)}
              aria-describedby={describedBy('status', errors.status)}
              className={controlClass(Boolean(errors.status))}
            >
              {DONATION_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {DONATION_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field id="notes" label="Notes" optional error={errors.notes}>
          <textarea
            id="notes"
            name="notes"
            rows={3}
            placeholder="Sizes, washing instructions, pickup hours…"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            aria-invalid={Boolean(errors.notes)}
            aria-describedby={describedBy('notes', errors.notes)}
            className={cn(controlClass(Boolean(errors.notes)), 'resize-y')}
          />
        </Field>

        <div className="flex flex-col-reverse gap-3 border-t border-line/80 pt-5 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting && <Spinner className="h-4 w-4" />}
            {submitting ? 'Saving…' : editing ? 'Save changes' : 'Add donation'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
