import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, controlClass, describedBy } from '../../components/ui/Field';
import { AlertIcon } from '../../components/ui/Icons';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/States';
import { ApiError, api } from '../../lib/api';
import { itemLinesLabel } from '../../lib/labels';
import type { Delivery } from '../../lib/types';

type FieldName = 'volunteerName' | 'volunteerContact' | 'body';

type FieldErrors = Partial<Record<FieldName, string>>;

const KNOWN_FIELDS: FieldName[] = ['volunteerName', 'volunteerContact', 'body'];

interface ClaimModalProps {
  delivery: Delivery;
  defaultName: string;
  onClose: () => void;
  onClaimed: (delivery: Delivery, volunteerName: string, claimToken: string) => void;
}

export function ClaimModal({ delivery, defaultName, onClose, onClaimed }: ClaimModalProps) {
  const [volunteerName, setVolunteerName] = useState(defaultName);
  const [volunteerContact, setVolunteerContact] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    const name = volunteerName.trim();
    const contact = volunteerContact.trim();
    const nextErrors: FieldErrors = {};
    if (name.length < 2) nextErrors.volunteerName = 'Add your full name, from 2 to 80 characters.';
    if (name.length > 80) nextErrors.volunteerName = 'Volunteer name must be 80 characters or fewer.';
    if (contact.length > 120) nextErrors.volunteerContact = 'Contact must be 120 characters or fewer.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setErrors({});
    try {
      const response = await api.claimDelivery(delivery.id, {
        volunteerName: name,
        volunteerContact: contact,
      });
      onClaimed(response.delivery, name, response.claimToken);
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
        setFormError('Something went wrong while claiming. Please try again.');
      }
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title="Claim this delivery"
      description={`${itemLinesLabel(delivery.items)} from ${delivery.pickupPoint} to ${delivery.shelterName}.`}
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

        <Field
          id="volunteerName"
          label="Your name"
          error={errors.volunteerName}
          hint="Only you can update the status of a delivery you claim. Use the same name each time."
        >
          <input
            id="volunteerName"
            name="volunteerName"
            type="text"
            autoComplete="name"
            placeholder="e.g. Maya Khan"
            value={volunteerName}
            onChange={(event) => setVolunteerName(event.target.value)}
            aria-invalid={Boolean(errors.volunteerName)}
            aria-describedby={describedBy('volunteerName', errors.volunteerName, 'hint')}
            className={controlClass(Boolean(errors.volunteerName))}
          />
        </Field>

        <Field
          id="volunteerContact"
          label="Contact"
          optional
          error={errors.volunteerContact}
          hint="Phone or email for the shelter. Kept private."
        >
          <input
            id="volunteerContact"
            name="volunteerContact"
            type="text"
            autoComplete="email"
            placeholder="e.g. maya@example.org"
            value={volunteerContact}
            onChange={(event) => setVolunteerContact(event.target.value)}
            aria-invalid={Boolean(errors.volunteerContact)}
            aria-describedby={describedBy('volunteerContact', errors.volunteerContact, 'hint')}
            className={controlClass(Boolean(errors.volunteerContact))}
          />
        </Field>

        <div className="flex flex-col-reverse gap-3 border-t border-line/80 pt-5 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting && <Spinner className="h-4 w-4" />}
            {submitting ? 'Claiming…' : 'Claim delivery'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
