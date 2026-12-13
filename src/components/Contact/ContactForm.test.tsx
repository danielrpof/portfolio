import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContactState } from '@/lib/contact-send';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import { ContactForm, type ContactStrings } from './ContactForm';

const mocks = vi.hoisted(() => ({
  sendContact:
    vi.fn<(previous: ContactState, data: FormData) => Promise<ContactState>>(),
}));

vi.mock('./actions', () => ({ sendContact: mocks.sendContact }));

const c = en.Contact;

const strings: ContactStrings = {
  hint: c.hint,
  privacy: c.privacy,
  labels: c.fields,
  errors: {
    name: {
      empty: c.errors.name.empty,
      tooLong: c.errors.name.tooLong.replace('{max}', '100'),
    },
    email: {
      empty: c.errors.email.empty,
      malformed: c.errors.email.malformed,
      characters: c.errors.email.characters,
      tooLong: c.errors.email.tooLong.replace('{max}', '254'),
    },
    message: {
      empty: c.errors.message.empty,
      tooLong: c.errors.message.tooLong.replace('{max}', '5000'),
    },
  },
  send: c.send,
  sending: c.sending,
  replyTime: c.replyTime,
  failure: c.failure,
  rejected: c.rejected,
  thanksTitle: c.thanks.title,
  another: c.thanks.another,
  honeypotLabel: c.honeypotLabel,
};

const valid = { name: 'Ana', email: 'ana@example.test', message: 'Hello' };

function setup() {
  const user = userEvent.setup();
  const view = render(<ContactForm locale="en" strings={strings} />);
  const name = screen.getByLabelText(c.fields.name);
  const email = screen.getByLabelText(c.fields.email);
  const message = screen.getByLabelText(c.fields.message);
  const send = () => screen.getByRole('button', { name: /^Send|^Sending/ });
  const form = view.container.querySelector('form') as HTMLFormElement;
  return { user, name, email, message, send, form };
}

type Setup = ReturnType<typeof setup>;

async function fill(
  { user, name, email, message }: Setup,
  values: Partial<typeof valid> = {},
) {
  const all = { ...valid, ...values };
  if (all.name) await user.type(name, all.name);
  if (all.email) await user.type(email, all.email);
  if (all.message) await user.type(message, all.message);
}

// A call that stays open until the test settles it.
function deferred() {
  let settle!: (state: ContactState) => void;
  let fail!: (error: Error) => void;
  const promise = new Promise<ContactState>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });
  return { promise, settle, fail };
}

function errorLine(field: string) {
  return document.getElementById(`contact-${field}-error`);
}

beforeEach(() => {
  mocks.sendContact.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('client validation', () => {
  it('shows the three empty messages, focuses Name and sends nothing', async () => {
    const form = setup();
    await form.user.click(form.send());

    for (const field of ['name', 'email', 'message'] as const) {
      const control = screen.getByLabelText(c.fields[field]);
      expect(control.getAttribute('aria-invalid')).toBe('true');
      expect(control.getAttribute('aria-describedby')).toBe(
        `contact-${field}-error`,
      );
      expect(errorLine(field)?.textContent).toBe(c.errors[field].empty);
    }
    expect(document.activeElement).toBe(form.name);
    expect(mocks.sendContact).not.toHaveBeenCalled();
  });

  it('flags a hidden character in the email as characters and focuses it', async () => {
    const form = setup();
    await fill(form, { email: '' });
    fireEvent.input(form.email, {
      target: { value: 'ana\u0085@example.test' },
    });
    await form.user.click(form.send());

    expect(errorLine('email')?.textContent).toBe(c.errors.email.characters);
    expect(form.email.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(form.email);
    expect(mocks.sendContact).not.toHaveBeenCalled();
  });

  it('shows only characters for an address with a hidden character and no at sign', async () => {
    const form = setup();
    await fill(form, { email: '' });
    fireEvent.input(form.email, { target: { value: 'ana\u202E' } });
    await form.user.click(form.send());

    expect(errorLine('email')?.textContent).toBe(c.errors.email.characters);
  });

  it('flags a name of only hidden characters as empty and focuses it', async () => {
    const form = setup();
    await fill(form, { name: '' });
    fireEvent.input(form.name, { target: { value: '\u200B\u202E' } });
    await form.user.click(form.send());

    expect(errorLine('name')?.textContent).toBe(c.errors.name.empty);
    expect(form.name.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(form.name);
    expect(mocks.sendContact).not.toHaveBeenCalled();
  });

  it('clears the characters message once the address is valid', async () => {
    const form = setup();
    await fill(form, { email: '' });
    fireEvent.input(form.email, {
      target: { value: 'ana\u200B@example.test' },
    });
    await form.user.click(form.send());
    fireEvent.input(form.email, { target: { value: 'ana@example.test' } });

    expect(errorLine('email')).toBeNull();
  });

  it('flags only a malformed email and focuses it', async () => {
    const form = setup();
    await fill(form, { email: 'not-an-email' });
    await form.user.click(form.send());

    expect(errorLine('email')?.textContent).toBe(c.errors.email.malformed);
    expect(document.activeElement).toBe(form.email);
    for (const control of [form.name, form.message]) {
      expect(control.hasAttribute('aria-invalid')).toBe(false);
      expect(control.hasAttribute('aria-describedby')).toBe(false);
    }
    expect(mocks.sendContact).not.toHaveBeenCalled();
  });

  it('focuses the first invalid field in page order, not the first field', async () => {
    const form = setup();
    await fill(form, { message: '' });
    await form.user.click(form.send());

    expect(errorLine('message')?.textContent).toBe(c.errors.message.empty);
    expect(document.activeElement).toBe(form.message);
    expect(mocks.sendContact).not.toHaveBeenCalled();
  });

  it('flags nothing while typing or on blur before a first submit', async () => {
    const form = setup();
    await form.user.type(form.email, 'not-an-email');
    await form.user.tab();

    expect(document.querySelectorAll('[aria-invalid]')).toHaveLength(0);
    expect(document.querySelectorAll('p[id$="-error"]')).toHaveLength(0);
  });

  it('clears a field as soon as it is valid and leaves the others alone', async () => {
    const form = setup();
    await form.user.click(form.send());
    await form.user.type(form.name, 'Ana');

    expect(errorLine('name')).toBeNull();
    expect(form.name.hasAttribute('aria-invalid')).toBe(false);
    expect(form.name.hasAttribute('aria-describedby')).toBe(false);
    expect(errorLine('email')?.textContent).toBe(c.errors.email.empty);
    expect(errorLine('message')?.textContent).toBe(c.errors.message.empty);

    // Still malformed: the message it already had stays as it was.
    await form.user.type(form.email, 'x');
    expect(errorLine('email')?.textContent).toBe(c.errors.email.empty);
    expect(form.email.getAttribute('aria-invalid')).toBe('true');
  });
});

describe('sending', () => {
  it('disables Send and announces it while pending, keeping the fields editable', async () => {
    const call = deferred();
    mocks.sendContact.mockReturnValue(call.promise);
    const form = setup();
    await fill(form);
    await form.user.click(form.send());

    const button = form.send() as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe(c.sending);
    expect(screen.getByRole('status').textContent).toBe(c.sending);
    for (const control of [form.name, form.email, form.message]) {
      expect((control as HTMLInputElement).disabled).toBe(false);
    }

    await act(async () => {
      call.settle({ status: 'sent', values: valid });
    });
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('calls the action once for two submits fired back to back', async () => {
    const call = deferred();
    mocks.sendContact.mockReturnValue(call.promise);
    const form = setup();
    await fill(form);

    fireEvent.submit(form.form);
    fireEvent.submit(form.form);
    await act(async () => {
      call.settle({ status: 'sent', values: valid });
    });

    expect(mocks.sendContact).toHaveBeenCalledTimes(1);
  });

  it('can send again after a result arrives', async () => {
    mocks.sendContact.mockResolvedValue({ status: 'failed', values: valid });
    const form = setup();
    await fill(form);
    await form.user.click(form.send());
    await form.user.click(form.send());

    expect(mocks.sendContact).toHaveBeenCalledTimes(2);
  });
});

describe('results', () => {
  it('focuses the thank-you with the name, marks it arrived and hides the form', async () => {
    mocks.sendContact.mockResolvedValue({ status: 'sent', values: valid });
    const form = setup();
    await fill(form);
    await form.user.click(form.send());

    const heading = await screen.findByRole('heading', { level: 3 });
    expect(heading.textContent).toBe(
      c.thanks.title.replace('{name}', valid.name),
    );
    expect(document.activeElement).toBe(heading);
    expect(heading.parentElement?.hasAttribute('data-arrived')).toBe(true);
    expect(form.form.hasAttribute('inert')).toBe(true);
  });

  it('focuses the failure message and keeps the typed values', async () => {
    mocks.sendContact.mockResolvedValue({ status: 'failed', values: valid });
    const form = setup();
    await fill(form);
    await form.user.click(form.send());

    const failure = await screen.findByText(c.failure);
    expect(document.activeElement).toBe(failure);
    expect((form.name as HTMLInputElement).value).toBe(valid.name);
    expect((form.email as HTMLInputElement).value).toBe(valid.email);
    expect((form.message as HTMLTextAreaElement).value).toBe(valid.message);
  });

  it('renders codes the server returns like codes from the browser', async () => {
    mocks.sendContact.mockResolvedValue({
      status: 'invalid',
      values: valid,
      errors: { email: 'malformed', message: 'tooLong' },
    });
    const form = setup();
    await fill(form);
    await form.user.click(form.send());

    await screen.findByText(c.errors.email.malformed);
    expect(errorLine('message')?.textContent).toBe(
      c.errors.message.tooLong.replace('{max}', '5000'),
    );
    expect(errorLine('name')).toBeNull();
    expect(form.email.getAttribute('aria-invalid')).toBe('true');
    expect(form.email.getAttribute('aria-describedby')).toBe(
      'contact-email-error',
    );
    expect(document.activeElement).toBe(form.email);
  });

  it('shows the reload line with the input kept when the call is rejected', async () => {
    // React reports the caught error to the console; the page never shows it.
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.sendContact.mockRejectedValue(new Error('network gone'));
    const form = setup();
    await fill(form);
    await form.user.click(form.send());

    const rejected = await screen.findByText(c.rejected);
    expect(rejected.id).toBe('contact-rejected');
    expect(document.activeElement).toBe(rejected);
    expect(rejected.getAttribute('tabindex')).toBe('-1');
    expect(rejected.hasAttribute('role')).toBe(false);
    expect(rejected.closest('[aria-live]')).toBeNull();
    expect(rejected.hasAttribute('data-off')).toBe(false);
    expect(
      document.getElementById('contact-failure')?.hasAttribute('data-off'),
    ).toBe(true);
    expect(screen.getByText(c.replyTime).hasAttribute('data-off')).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('');

    // Only the error's name is logged: never its text, never anything typed.
    const ours = log.mock.calls.filter(
      ([first]) => first === 'contact: form call failed',
    );
    expect(ours).toEqual([['contact: form call failed', 'Error']]);
    expect(JSON.stringify(ours)).not.toContain('network gone');
    expect(JSON.stringify(ours)).not.toContain(valid.email);
    expect(
      (screen.getByLabelText(c.fields.name) as HTMLInputElement).value,
    ).toBe(valid.name);
    expect(
      (screen.getByLabelText(c.fields.email) as HTMLInputElement).value,
    ).toBe(valid.email);
    expect(
      (screen.getByLabelText(c.fields.message) as HTMLTextAreaElement).value,
    ).toBe(valid.message);
    expect(screen.queryByText(/network gone/)).toBeNull();
    expect(screen.queryByText(c.failure)?.hasAttribute('data-off')).toBe(true);
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
    expect(document.querySelectorAll('p[id$="-error"]')).toHaveLength(0);
    expect(
      (screen.getByRole('button', { name: c.send }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
});

describe('Send another message', () => {
  it('discards the result, empties the form and focuses Name', async () => {
    mocks.sendContact.mockResolvedValue({ status: 'sent', values: valid });
    const form = setup();
    await fill(form);
    await form.user.click(form.send());

    const link = await screen.findByRole('link', { name: c.thanks.another });
    const proceeded = fireEvent.click(link);

    expect(proceeded).toBe(false);
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
    const name = screen.getByLabelText(c.fields.name) as HTMLInputElement;
    expect(name.value).toBe('');
    expect(
      (screen.getByLabelText(c.fields.email) as HTMLInputElement).value,
    ).toBe('');
    expect(
      (screen.getByLabelText(c.fields.message) as HTMLTextAreaElement).value,
    ).toBe('');
    expect(document.activeElement).toBe(name);
    expect(document.querySelector('[data-arrived]')).toBeNull();
    expect(document.querySelector('form')?.hasAttribute('inert') ?? false).toBe(
      false,
    );
  });
});

describe('preface and notice slot', () => {
  it('puts the privacy note after the hint and before the first field, outside the notice cell', () => {
    const form = setup();
    const note = document.getElementById('contact-privacy') as HTMLElement;

    expect(note.textContent).toBe(c.privacy);
    expect(form.form.contains(note)).toBe(true);
    const hint = screen.getByText(c.hint);
    expect(
      hint.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const firstLabel = form.form.querySelector('label') as HTMLElement;
    expect(
      note.compareDocumentPosition(firstLabel) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const notice = (document.getElementById('contact-failure') as HTMLElement)
      .parentElement as HTMLElement;
    expect(notice.contains(note)).toBe(false);
    expect(note.querySelector('a, svg, img, input')).toBeNull();
  });

  it('makes the note inert with the form after a send', async () => {
    mocks.sendContact.mockResolvedValue({ status: 'sent', values: valid });
    const form = setup();
    await fill(form);
    await form.user.click(form.send());
    await screen.findByRole('heading', { level: 3 });

    const note = document.getElementById('contact-privacy') as HTMLElement;
    expect(note.closest('[inert]')).toBe(form.form);
  });

  function visibleNotices() {
    const notice = (document.getElementById('contact-failure') as HTMLElement)
      .parentElement as HTMLElement;
    return [...notice.children].filter((el) => !el.hasAttribute('data-off'));
  }

  it('shows exactly one of the three notice strings when idle', () => {
    setup();
    const shown = visibleNotices();

    expect(shown).toHaveLength(1);
    expect(shown[0]?.textContent).toBe(c.replyTime);
  });

  it('shows exactly one of the three notice strings after a failed result', async () => {
    mocks.sendContact.mockResolvedValue({ status: 'failed', values: valid });
    const form = setup();
    await fill(form);
    await form.user.click(form.send());
    await screen.findByText(c.failure);

    const shown = visibleNotices();
    expect(shown).toHaveLength(1);
    expect(shown[0]?.id).toBe('contact-failure');
  });

  it('shows exactly one of the three notice strings after a rejected call, then the reply line again on the next send', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.sendContact.mockRejectedValueOnce(new Error('gone'));
    const form = setup();
    await fill(form);
    await form.user.click(form.send());
    await screen.findByText(c.rejected);

    const shown = visibleNotices();
    expect(shown).toHaveLength(1);
    expect(shown[0]?.id).toBe('contact-rejected');

    const call = deferred();
    mocks.sendContact.mockReturnValue(call.promise);
    await form.user.click(form.send());
    expect(visibleNotices().map((el) => el.textContent)).toEqual([c.replyTime]);
    await act(async () => {
      call.settle({ status: 'sent', values: valid });
    });
  });
});

describe('notice and privacy copy', () => {
  const forbidden = [
    'http',
    'sorry',
    'apolog',
    'lo siento',
    'perdón',
    '429',
    'deploy',
    'server',
    'network',
    'above',
    'below',
    'beside',
    'arriba',
    'abajo',
  ];

  it('names the Direct links the rejected line points to', () => {
    expect(c.rejected).toContain('LinkedIn');
    expect(c.rejected).toContain('GitHub');
    expect(es.Contact.rejected).toContain('LinkedIn');
    expect(es.Contact.rejected).toContain('GitHub');
  });

  it.each([
    ['en', en.Contact],
    ['es', es.Contact],
  ] as const)(
    'keeps technical detail, apology and positional words out of the %s notice strings',
    (_locale, copy) => {
      for (const text of [copy.rejected, copy.failure, copy.privacy]) {
        const lower = text.toLowerCase();
        for (const word of forbidden) expect(lower).not.toContain(word);
      }
    },
  );

  it.each([
    ['en', en.Contact],
    ['es', es.Contact],
  ] as const)(
    'keeps security, retention, legal and provider claims out of the %s privacy note',
    (_locale, copy) => {
      const lower = copy.privacy.toLowerCase();
      for (const word of [
        'secure',
        'segur',
        'encrypt',
        'cifr',
        'gdpr',
        'rgpd',
        'resend',
        'delete',
        'elimin',
        'retain',
        'conserv',
      ])
        expect(lower).not.toContain(word);
    },
  );
});
