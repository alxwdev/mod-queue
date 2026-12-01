'use client';

import { useQuery } from '@apollo/client/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  BAN_DURATION_DAYS,
  formatBanDuration,
  MAX_MESSAGE_LENGTH,
  moderationFormSchema,
  type ModerationFormValues,
  type TemplateVars,
} from '@modqueue/shared';
import { type KeyboardEvent, type RefObject, useEffect, useId, useRef } from 'react';
import { type Control, Controller, useController, useForm, useWatch } from 'react-hook-form';
import { useAnnounce } from '@/components/feedback/announcer';
import { ErrorState } from '@/components/feedback/error-state';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { REMOVAL_REASONS_QUERY } from '@/features/removal-reasons/removal-reasons.graphql';
import type { QueueItemFieldsFragment, RemovalReasonFieldsFragment } from '@/gql/graphql';
import { formatCount, formatNumber } from '@/lib/format/number';
import { formDefaults, type ModerationMode } from './form-defaults';
import { MessagePreview } from './message-preview';

function actionLabel(mode: ModerationMode, targets: readonly QueueItemFieldsFragment[]) {
  if (mode === 'remove') return `Remove ${formatCount(targets.length, 'item')}`;
  const usernames = new Map(targets.map(({ author }) => [author.id, author.username]));
  const [onlyUsername] = usernames.values();
  return usernames.size === 1 && onlyUsername !== undefined
    ? `Ban ${onlyUsername}`
    : `Ban ${formatCount(usernames.size, 'author')}`;
}

type ModerationDialogProps = {
  open: boolean;
  mode: ModerationMode;
  /** The items to remove, or the items whose authors to ban. */
  targets: readonly QueueItemFieldsFragment[];
  onOpenChange: (open: boolean) => void;
  /** Gets the values of the valid form; the dialog closes first. */
  onSubmitted: (values: ModerationFormValues) => void;
  /** Moves the focus when the dialog has closed. */
  onCloseAutoFocus: (event: Event) => void;
};

/** The dialog that removes items, or bans their authors, with a reason and a message. */
export function ModerationDialog({
  open,
  mode,
  targets,
  onOpenChange,
  onSubmitted,
  onCloseAutoFocus,
}: ModerationDialogProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  // The reasons load again each time the dialog opens; the ones of the last time show meanwhile.
  const { data, error, refetch } = useQuery(REMOVAL_REASONS_QUERY, { skip: !open });
  const reasons = data?.removalReasons;
  const label = actionLabel(mode, targets);

  function submit(values: ModerationFormValues) {
    // The dialog stays on screen while it fades out: the same form must not be sent again.
    if (!open) return;
    onOpenChange(false);
    onSubmitted(values);
  }

  function submitOnCtrlEnter(event: KeyboardEvent) {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    // Else Enter also activates the focused button, such as Close.
    event.preventDefault();
    if (!event.repeat) formRef.current?.requestSubmit();
  }

  function renderBody() {
    if (reasons === undefined) {
      return error ? (
        <ErrorState
          title="Couldn't load the removal reasons"
          description="Check your connection, then retry."
          // The query result gives a refetch error as `error`, and Apollo handles the rejection.
          onRetry={() => void refetch()}
        />
      ) : (
        <div className="flex justify-center py-12">
          <Spinner label="Loading the removal reasons" />
        </div>
      );
    }
    if (reasons.length === 0) {
      return (
        <p className="text-sm">
          There are no removal reasons. Add one on the Removal reasons page.
        </p>
      );
    }
    return (
      <ModerationForm
        id={formId}
        formRef={formRef}
        mode={mode}
        targets={targets}
        reasons={reasons}
        onSubmit={submit}
      />
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={label}
      size="lg"
      onKeyDown={submitOnCtrlEnter}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <Button
          type="submit"
          form={formId}
          variant={mode === 'ban' ? 'danger' : 'primary'}
          disabled={!reasons?.length}
          // On phone the footer is the bottom bar of the full-screen dialog.
          className="max-md:h-11 max-md:flex-1"
        >
          {label}
        </Button>
      }
    >
      {renderBody()}
    </Dialog>
  );
}

type ModerationFormProps = {
  id: string;
  formRef: RefObject<HTMLFormElement | null>;
  mode: ModerationMode;
  targets: readonly QueueItemFieldsFragment[];
  reasons: readonly RemovalReasonFieldsFragment[];
  onSubmit: (values: ModerationFormValues) => void;
};

// The fields that can be invalid, in the order of the form.
const FIELDS = ['removalReasonId', 'confirmPermanent', 'messageToUser'] as const;

// The fields are Controllers, not `register()` calls: RHF focuses the first invalid field in the
// order of registration, and Controllers register in the order of the JSX.
function ModerationForm({ id, formRef, mode, targets, reasons, onSubmit }: ModerationFormProps) {
  const { control, handleSubmit, resetField, setFocus, getFieldState, formState } =
    useForm<ModerationFormValues>({
      resolver: zodResolver(moderationFormSchema),
      defaultValues: formDefaults(mode),
      mode: 'onTouched',
    });
  const [removalReasonId, notifyUser, message = '', duration] = useWatch({
    control,
    name: ['removalReasonId', 'notifyUser', 'messageToUser', 'duration'],
  });
  // Read in the render: RHF tracks only the parts of the form state that a render reads.
  const isMessageEdited = formState.dirtyFields.messageToUser === true;
  const reasonErrorId = useId();
  const limitId = useId();
  const announce = useAnnounce();

  useEffect(() => {
    // The reasons came after the dialog had opened, so its focus is on Close.
    const dialog = formRef.current?.closest('[role="dialog"]');
    if (dialog?.contains(document.activeElement)) setFocus('removalReasonId');
  }, [formRef, setFocus]);

  function announceError() {
    const focused = document.activeElement;
    const invalid = FIELDS.map((name) => getFieldState(name).error).find(
      (error) => error !== undefined,
    );
    // RHF focuses the first invalid field after this call, and screen readers read its error then.
    // When the focus is there already, nothing is read.
    setTimeout(() => {
      if (invalid?.message !== undefined && document.activeElement === focused) {
        announce(invalid.message, 'assertive');
      }
    });
  }

  function fillMessage(reasonId: string) {
    const reason = reasons.find((each) => each.id === reasonId);
    if (!reason || isMessageEdited) return;
    // As the new default value: the message counts as edited when it differs from the template.
    resetField('messageToUser', { defaultValue: reason.messageTemplate });
  }

  const [firstTarget] = targets;
  const vars: TemplateVars = {
    username: firstTarget?.author.username,
    community: firstTarget?.community.name,
    reason: reasons.find((reason) => reason.id === removalReasonId)?.title,
    // As in the API: only a ban has a duration.
    duration:
      mode === 'ban'
        ? formatBanDuration(duration === 'permanent' ? null : Number(duration))
        : undefined,
  };

  return (
    <form
      ref={formRef}
      id={id}
      noValidate
      onSubmit={(event) => void handleSubmit(onSubmit, announceError)(event)}
      className="flex flex-col gap-5"
    >
      <Controller
        control={control}
        name="removalReasonId"
        // No `onBlur`: the dialog opens with the focus here, and an error on the way out would move
        // the fields below under the pointer.
        render={({ field: { ref, value, onChange }, fieldState: { error } }) => (
          <div className="flex flex-col gap-1">
            <RadioGroup
              ref={ref}
              label="Reason"
              value={value}
              onValueChange={(reasonId) => {
                onChange(reasonId);
                fillMessage(reasonId);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? reasonErrorId : undefined}
            >
              {reasons.map((reason) => (
                <RadioGroupItem
                  key={reason.id}
                  value={reason.id}
                  label={reason.title}
                  description={<span className="line-clamp-1">{reason.messageTemplate}</span>}
                />
              ))}
            </RadioGroup>
            <FieldError id={reasonErrorId} message={error?.message} />
          </div>
        )}
      />
      {mode === 'ban' && (
        <BanFields control={control} onDurationChange={() => resetField('confirmPermanent')} />
      )}
      <Controller
        control={control}
        name="notifyUser"
        render={({ field: { ref, value, onChange } }) => (
          <Switch
            ref={ref}
            label="Send a message to the user"
            checked={value}
            onCheckedChange={onChange}
          />
        )}
      />
      {notifyUser && (
        // Side by side from md: the preview stays in view while the moderator types.
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-4">
          <Controller
            control={control}
            name="messageToUser"
            render={({ field, fieldState: { error } }) => (
              <div className="flex flex-col gap-1">
                <Field label="Message" error={error?.message}>
                  <Textarea rows={5} aria-describedby={limitId} {...field} />
                </Field>
                {/* The limit, not the counter: NVDA reads a description each time it changes. */}
                <VisuallyHidden id={limitId}>
                  Up to {formatNumber(MAX_MESSAGE_LENGTH)} characters
                </VisuallyHidden>
                <p className="text-right text-xs text-fg-muted tabular-nums">
                  {/* Trimmed, as the schema counts. */}
                  {formatNumber(message.trim().length)} of {formatNumber(MAX_MESSAGE_LENGTH)}{' '}
                  characters
                </p>
              </div>
            )}
          />
          <MessagePreview message={message} vars={vars} isBulk={targets.length > 1} />
        </div>
      )}
    </form>
  );
}

const BAN_DURATIONS = [
  ...BAN_DURATION_DAYS.map((days) => ({ value: String(days), label: formatBanDuration(days) })),
  { value: 'permanent', label: 'Permanent' },
];

function BanFields({
  control,
  onDurationChange,
}: {
  control: Control<ModerationFormValues>;
  onDurationChange: () => void;
}) {
  const {
    field: { ref: durationRef, value: duration, onChange: changeDuration },
  } = useController({ control, name: 'duration' });
  // Also without the checkbox: so it registers before the fields below it (see ModerationForm).
  const {
    field: { ref: confirmRef, value: isConfirmed = false, onChange: changeConfirmed },
    fieldState: { error },
  } = useController({ control, name: 'confirmPermanent' });
  const errorId = useId();

  return (
    <>
      <RadioGroup
        ref={durationRef}
        label="Ban duration"
        value={duration}
        onValueChange={(value) => {
          changeDuration(value);
          // Each permanent ban is confirmed anew.
          onDurationChange();
        }}
      >
        {BAN_DURATIONS.map(({ value, label }) => (
          <RadioGroupItem key={value} value={value} label={label} />
        ))}
      </RadioGroup>
      {duration === 'permanent' && (
        <div className="flex flex-col gap-1">
          <Checkbox
            ref={confirmRef}
            label="I understand this ban is permanent"
            checked={isConfirmed}
            onCheckedChange={(checked) => changeConfirmed(checked === true)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
          />
          <FieldError id={errorId} message={error?.message} />
        </div>
      )}
    </>
  );
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (message === undefined) return null;
  return (
    <p id={id} className="text-xs text-danger">
      {message}
    </p>
  );
}
