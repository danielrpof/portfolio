'use client';

import {
  Component,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { ContactState } from '@/lib/contact-send';
import { sendContact } from './actions';
import styles from './Contact.module.css';
import {
  LIMITS,
  validateContact,
  type ContactValues,
  type ErrorCode,
  type Field,
  type FieldErrors,
} from './validate';

// Every visible string arrives as a prop, already in the page's language, so
// this file needs no internationalisation library in the browser bundle. The
// thank-you title is still a template: its name slot is filled here.
export type ContactStrings = {
  hint: string;
  labels: Record<Field, string>;
  errors: Record<Field, Partial<Record<ErrorCode, string>>>;
  send: string;
  sending: string;
  replyTime: string;
  failure: string;
  thanksTitle: string;
  another: string;
  honeypotLabel: string;
};

const IDLE: ContactState = {
  status: 'idle',
  values: { name: '', email: '', message: '' },
};

const FIELDS: readonly Field[] = ['name', 'email', 'message'];

type Locale = 'en' | 'es';

// One run is one mount of the inner form. A new run (a new epoch) starts the
// form over from `initial`, which is how a rejected call and "Send another
// message" both leave the form in a known state.
type Run = { epoch: number; initial: ContactState; focusName: boolean };

function readValues(form: HTMLFormElement): ContactValues {
  const data = new FormData(form);
  const read = (key: Field) => {
    const entry = data.get(key);
    return typeof entry === 'string' ? entry : '';
  };
  return { name: read('name'), email: read('email'), message: read('message') };
}

// Catches the error React rethrows when the action call itself is rejected (the
// network dropped, or a redeploy made the action unknown). The error is never
// rendered or kept: the parent starts a new run in the failed state instead.
class FailureBoundary extends Component<
  { onReject: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onReject();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function ContactForm({
  locale,
  strings,
}: {
  locale: Locale;
  strings: ContactStrings;
}) {
  const lastValues = useRef<ContactValues>(IDLE.values);
  const [run, setRun] = useState<Run>({
    epoch: 0,
    initial: IDLE,
    focusName: false,
  });

  function rejected() {
    setRun((current) => ({
      epoch: current.epoch + 1,
      initial: { status: 'failed', values: lastValues.current },
      focusName: false,
    }));
  }

  function sendAnother() {
    setRun((current) => ({
      epoch: current.epoch + 1,
      initial: IDLE,
      focusName: true,
    }));
  }

  return (
    <FailureBoundary key={run.epoch} onReject={rejected}>
      <ContactFormInner
        key={run.epoch}
        locale={locale}
        strings={strings}
        initial={run.initial}
        focusName={run.focusName}
        onSubmitValues={(values) => {
          lastValues.current = values;
        }}
        onSendAnother={sendAnother}
      />
    </FailureBoundary>
  );
}

function ContactFormInner({
  locale,
  strings,
  initial,
  focusName,
  onSubmitValues,
  onSendAnother,
}: {
  locale: Locale;
  strings: ContactStrings;
  initial: ContactState;
  focusName: boolean;
  onSubmitValues: (values: ContactValues) => void;
  onSendAnother: () => void;
}) {
  // The action is passed as imported: a wrapper would carry no server
  // reference, and the form could not post before it hydrates. The permalink
  // keeps the locale prefix because the locale proxy never sees that post. It
  // carries a query and no fragment on purpose: a browser skips `autofocus`
  // when the address names an element of the page, and with the same path the
  // thank-you's "Send another message" link would only scroll instead of
  // loading a fresh page.
  const [state, formAction, pending] = useActionState(
    sendContact,
    initial,
    `/${locale}?contact`,
  );

  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const thanksRef = useRef<HTMLHeadingElement>(null);
  const failureRef = useRef<HTMLParagraphElement>(null);
  // True from a valid submit until its result arrives, so a second submit that
  // fires before the disabled button has rendered cannot start a second send.
  const inFlight = useRef(false);

  // The codes on screen: the server's for a posted result, the browser's for a
  // blocked submit. A new result replaces whatever was shown before it.
  const [previous, setPrevious] = useState(state);
  const [shown, setShown] = useState<FieldErrors>(
    state.status === 'invalid' ? state.errors : {},
  );
  const [focusRequest, setFocusRequest] = useState<{ field: Field } | null>(
    null,
  );
  // Only a send made in this page gets the arrival animation; a thank-you that
  // came back in a full-page response never does.
  const [submittedHere, setSubmittedHere] = useState(false);

  if (previous !== state) {
    setPrevious(state);
    setShown(state.status === 'invalid' ? state.errors : {});
  }

  useEffect(() => {
    formRef.current?.setAttribute('data-hydrated', '');
  }, []);

  useEffect(() => {
    if (!pending) inFlight.current = false;
  }, [state, pending]);

  // React focuses form controls on mount only, and never the heading or the
  // failure paragraph, so each outcome moves focus by script. On a page that
  // already focused the same element through `autofocus` this changes nothing.
  function focusField(field: Field) {
    const control =
      field === 'name'
        ? nameRef.current
        : field === 'email'
          ? emailRef.current
          : messageRef.current;
    control?.focus();
  }

  useEffect(() => {
    if (state.status === 'sent') thanksRef.current?.focus();
    else if (state.status === 'failed') failureRef.current?.focus();
    else if (state.status === 'invalid') {
      const first = FIELDS.find((field) => state.errors[field]);
      if (first) focusField(first);
    }
  }, [state]);

  // A new run is a new mount, so this fires once per "Send another message".
  useEffect(() => {
    if (focusName) nameRef.current?.focus();
  }, [focusName]);

  useEffect(() => {
    if (focusRequest) focusField(focusRequest.field);
  }, [focusRequest]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (inFlight.current) {
      event.preventDefault();
      return;
    }
    const values = readValues(event.currentTarget);
    onSubmitValues(values);

    // The same check the server runs. A blocked submit makes no request.
    const codes = validateContact(values);
    const first = FIELDS.find((field) => codes[field]);
    if (first) {
      event.preventDefault();
      setShown(codes);
      setFocusRequest({ field: first });
      return;
    }

    inFlight.current = true;
    setSubmittedHere(true);
    setShown({});
  }

  // After a failed submit a field's message goes as soon as its value is valid.
  // Nothing is ever added or reworded while typing, and nothing runs on blur.
  function onInput(event: FormEvent<HTMLFormElement>) {
    const current = validateContact(readValues(event.currentTarget));
    setShown((before) => {
      const next: FieldErrors = {};
      let changed = false;
      for (const field of FIELDS) {
        const code = before[field];
        if (!code) continue;
        if (current[field]) next[field] = code;
        else changed = true;
      }
      return changed ? next : before;
    });
  }

  function another(event: MouseEvent<HTMLAnchorElement>) {
    // A modified click keeps its meaning (a new tab, a new window).
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    onSendAnother();
  }

  const sent = state.status === 'sent';
  const failed = state.status === 'failed';
  // A sent form stays in the page, hidden, so its fields start empty.
  const values = sent ? IDLE.values : state.values;
  const firstInvalid = FIELDS.find((field) => shown[field]);
  const name = state.values.name.trim();

  function describe(field: Field) {
    return shown[field]
      ? {
          'aria-invalid': true as const,
          'aria-describedby': `contact-${field}-error`,
        }
      : {};
  }

  function error(field: Field) {
    const code = shown[field];
    if (!code) return null;
    return (
      <p className={styles.error} id={`contact-${field}-error`}>
        {strings.errors[field][code]}
      </p>
    );
  }

  return (
    <>
      <div className={styles.stage}>
        <form
          ref={formRef}
          action={formAction}
          onSubmit={onSubmit}
          onInput={onInput}
          noValidate
          data-contact-form
          className={styles.form}
          inert={sent}
          data-gone={sent ? '' : undefined}
        >
          <p className={styles.hint}>{strings.hint}</p>
          <input type="hidden" name="locale" value={locale} />
          <div className={styles.group}>
            <label className={styles.label} htmlFor="contact-name">
              {strings.labels.name}
            </label>
            <input
              ref={nameRef}
              className={styles.field}
              id="contact-name"
              name="name"
              type="text"
              autoComplete="name"
              enterKeyHint="next"
              autoCapitalize="words"
              spellCheck={false}
              required
              maxLength={LIMITS.name}
              defaultValue={values.name}
              autoFocus={firstInvalid === 'name'}
              {...describe('name')}
            />
            <div className={styles.slot}>{error('name')}</div>
          </div>
          <div className={styles.group}>
            <label className={styles.label} htmlFor="contact-email">
              {strings.labels.email}
            </label>
            <input
              ref={emailRef}
              className={styles.field}
              id="contact-email"
              name="email"
              type="email"
              autoComplete="email"
              enterKeyHint="next"
              autoCapitalize="off"
              spellCheck={false}
              required
              maxLength={LIMITS.email}
              defaultValue={values.email}
              autoFocus={firstInvalid === 'email'}
              {...describe('email')}
            />
            <div className={styles.slot}>{error('email')}</div>
          </div>
          <div className={styles.group}>
            <label className={styles.label} htmlFor="contact-message">
              {strings.labels.message}
            </label>
            <textarea
              ref={messageRef}
              className={`${styles.field} ${styles.textarea}`}
              id="contact-message"
              name="message"
              rows={5}
              required
              maxLength={LIMITS.message}
              defaultValue={values.message}
              autoFocus={firstInvalid === 'message'}
              {...describe('message')}
            />
            <div className={styles.slot}>{error('message')}</div>
          </div>
          <div className={styles.actions}>
            <button type="submit" className={styles.send} disabled={pending}>
              {pending ? strings.sending : strings.send}
            </button>
          </div>
          <div className={styles.notice}>
            <p className={styles.reply} data-off={failed ? '' : undefined}>
              {strings.replyTime}
            </p>
            <p
              ref={failureRef}
              id="contact-failure"
              className={styles.failure}
              tabIndex={-1}
              autoFocus={failed}
              data-off={failed ? undefined : ''}
            >
              {strings.failure}
            </p>
          </div>
          <div className={styles.trap} aria-hidden="true">
            <label htmlFor="contact-ref-code">{strings.honeypotLabel}</label>
            <input
              id="contact-ref-code"
              name="ref_code"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              defaultValue=""
            />
          </div>
        </form>
        {sent ? (
          <div
            className={styles.thanks}
            data-arrived={submittedHere ? '' : undefined}
          >
            <h3
              ref={thanksRef}
              id="contact-thanks"
              className={styles.thanksTitle}
              tabIndex={-1}
              autoFocus
            >
              {strings.thanksTitle.replace('{name}', () => name)}
            </h3>
            <p>{strings.replyTime}</p>
            <a
              className={styles.another}
              href={`/${locale}#contact`}
              onClick={another}
            >
              {strings.another}
            </a>
          </div>
        ) : null}
      </div>
      <p role="status" className="srOnly">
        {pending ? strings.sending : ''}
      </p>
    </>
  );
}
