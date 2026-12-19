import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, controlClass, describedBy } from '../../components/ui/Field';
import { AlertIcon } from '../../components/ui/Icons';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/States';
import { ApiError, api } from '../../lib/api';
import { cn } from '../../lib/cn';
import {
  ITEM_TYPES,
  ITEM_TYPE_LABELS,
  MAX_QUANTITY,
  REQUEST_PRIORITIES,
  REQUEST_PRIORITY_LABELS,
} from '../../lib/labels';
import type { ItemType, RequestPriority, ShelterRequest } from '../../lib/types';

type FieldName =
  | 'shelterName'
  | 'location'
  | 'contactName'
  | 'contactEmail'
  | 'priority'
  | 'quantity'
  | 'items'
  | 'notes';

type FieldErrors = Partial<Record<FieldName, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const KNOWN_FIELDS: FieldName[] = [
  'shelterName',
  'location',
  'contactName',
  'contactEmail',
  'priority',
  'quantity',
  'items',
  'notes',
];

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

interface RequestFormModalProps {
  onClose: () => void;
  onSaved: (request: ShelterRequest) => void;
}

export function RequestFormModal({ onClose, onSaved }: RequestFormModalProps) {
  const [shelterName, setShelterName] = useState('');
  const [location, setLocation] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [priority, setPriority] = useState<RequestPriority>('medium');
  const [itemType, setItemType] = useState<ItemType>('blanket');
  const [quantity, setQuantity] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    // Quick client checks for friendly feedback. The API validates everything again.
    const nextErrors: FieldErrors = {};
    if (shelterName.trim().length < 2) {
      nextErrors.shelterName = 'Add the shelter name, for example "Riverside Warm Shelter".';
    }
    if (location.trim().length < 2) {
      nextErrors.location = 'Add the shelter location, for example "Riverside East".';
    }
    if (contactName.trim().length < 2) {
      nextErrors.contactName = 'Add a contact name for this request.';
    }
    const email = contactEmail.trim();
    if (email !== '' && !EMAIL_PATTERN.test(email)) {
      nextErrors.contactEmail = 'Enter a valid email address, for example name@example.org.';
    }
    const rawQuantity = quantity.trim();
    const parsedQuantity = Number(rawQuantity);
    if (
      rawQuantity === '' ||
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity < 1 ||
      parsedQuantity > MAX_QUANTITY
    ) {
      nextErrors.quantity = `Enter a whole number from 1 to ${MAX_QUANTITY.toLocaleString('en-US')}.`;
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
      const response = await api.createRequest({
        shelterName: shelterName.trim(),
        location: location.trim(),
        contactName: contactName.trim(),
        contactEmail: email,
        priority,
        items: [{ itemType, quantity: parsedQuantity }],
        notes: notes.trim(),
      });
      onSaved(response.request);
    } catch (error) {
      if (error instanceof ApiError) {
        const details = error.details ?? {};
        const fieldErrors: FieldErrors = {};
        for (const field of KNOWN_FIELDS) {
          const value = details[field];
          if (typeof value === 'string') fieldErrors[field] = value;
        }
        if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors);
        setFormError(error.message);
      } else {
        setFormError('Something went wrong while sending the request. Please try again.');
      }
      setSubmitting(false);
    }
  }

  const quantityError = errors.quantity ?? errors.items;

  return (
    <Modal
      title="New shelter request"
      description="Tell us what your shelter needs and where to deliver it. An admin approves the request and reserves stock."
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

        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="shelterName" label="Shelter name" error={errors.shelterName}>
            <input
              id="shelterName"
              name="shelterName"
              type="text"
              autoComplete="organization"
              placeholder="e.g. Riverside Warm Shelter"
              value={shelterName}
              onChange={(event) => setShelterName(event.target.value)}
              aria-invalid={Boolean(errors.shelterName)}
              aria-describedby={describedBy('shelterName', errors.shelterName)}
              className={controlClass(Boolean(errors.shelterName))}
            />
          </Field>

          <Field id="location" label="Location" error={errors.location}>
            <input
              id="location"
              name="location"
              type="text"
              autoComplete="off"
              placeholder="e.g. Riverside East"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              aria-invalid={Boolean(errors.location)}
              aria-describedby={describedBy('location', errors.location)}
              className={controlClass(Boolean(errors.location))}
            />
          </Field>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="contactName" label="Contact name" error={errors.contactName}>
            <input
              id="contactName"
              name="contactName"
              type="text"
              autoComplete="name"
              placeholder="e.g. Jordan Lee"
              value={contactName}
              onChange={(event) => setContactName(event.target.value)}
              aria-invalid={Boolean(errors.contactName)}
              aria-describedby={describedBy('contactName', errors.contactName)}
              className={controlClass(Boolean(errors.contactName))}
            />
          </Field>

          <Field
            id="contactEmail"
            label="Contact email"
            optional
            error={errors.contactEmail}
            hint="Kept private. Only admins use it to reach you."
          >
            <input
              id="contactEmail"
              name="contactEmail"
              type="email"
              autoComplete="email"
              placeholder="e.g. jordan@example.org"
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
              aria-invalid={Boolean(errors.contactEmail)}
              aria-describedby={describedBy('contactEmail', errors.contactEmail, 'hint')}
              className={controlClass(Boolean(errors.contactEmail))}
            />
          </Field>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="priority" label="Priority" error={errors.priority}>
            <select
              id="priority"
              name="priority"
              value={priority}
              onChange={(event) => setPriority(event.target.value as RequestPriority)}
              aria-invalid={Boolean(errors.priority)}
              aria-describedby={describedBy('priority', errors.priority)}
              className={controlClass(Boolean(errors.priority))}
            >
              {REQUEST_PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {REQUEST_PRIORITY_LABELS[value]}
                </option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field id="itemType" label="Item type" error={errors.items}>
              <select
                id="itemType"
                name="itemType"
                value={itemType}
                onChange={(event) => setItemType(event.target.value as ItemType)}
                className={controlClass(Boolean(errors.items))}
              >
                {ITEM_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {capitalized(ITEM_TYPE_LABELS[type].many)}
                  </option>
                ))}
              </select>
            </Field>

            <Field id="quantity" label="Quantity" error={errors.quantity}>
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
                aria-invalid={Boolean(quantityError)}
                aria-describedby={describedBy('quantity', quantityError)}
                className={controlClass(Boolean(quantityError))}
              />
            </Field>
          </div>
        </div>

        <Field
          id="notes"
          label="Notes"
          optional
          error={errors.notes}
          hint="Sizes, delivery hours or anything the driver should know."
        >
          <textarea
            id="notes"
            name="notes"
            rows={3}
            placeholder="e.g. Deliver to the side door between 9:00 and 17:00."
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            aria-invalid={Boolean(errors.notes)}
            aria-describedby={describedBy('notes', errors.notes, 'hint')}
            className={cn(controlClass(Boolean(errors.notes)), 'resize-y')}
          />
        </Field>

        <div className="flex flex-col-reverse gap-3 border-t border-line/80 pt-5 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting && <Spinner className="h-4 w-4" />}
            {submitting ? 'Sending…' : 'Send request'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
