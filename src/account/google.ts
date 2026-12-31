// "Sign in with Google" in a small window of its own. Google sends it back to
// public/signed-in.html, which hands its word over; the server checks it.

const CHANNEL = 'fast-lahore.signed-in';
const WAITS_MS = 5 * 60_000;
let stop: (() => void) | undefined;

export interface Word {
  token: string;
  nonce: string;
}

/** Call it in the click itself, or the browser blocks the window. */
export function askGoogle(client: string): Promise<Word> {
  stop?.();
  const nonce = crypto.randomUUID(),
    state = crypto.randomUUID();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: client,
    // The address with the port that the game was opened on.
    redirect_uri: `${location.origin}/signed-in.html`,
    response_type: 'id_token',
    scope: 'openid email',
    hd: 'lhr.nu.edu.pk',
    prompt: 'select_account',
    nonce,
    state,
  }).toString();
  return new Promise((done, fail) => {
    const channel = new BroadcastChannel(CHANNEL);
    const end = (why?: string) => {
      clearTimeout(timer);
      channel.close();
      stop = undefined;
      if (why) fail(new Error(why));
    };
    const timer = setTimeout(() => end('The sign-in took too long.'), WAITS_MS);
    stop = () => end('');
    channel.onmessage = (e: MessageEvent<unknown>) => {
      const said = new URLSearchParams(String(e.data).replace(/^#/, ''));
      if (said.get('state') !== state) return;
      const token = said.get('id_token');
      end(token ? undefined : 'You are not signed in. Try again.');
      if (token) done({ token, nonce });
    };
    if (!window.open(url, 'fast-lahore-google', 'popup,width=480,height=640'))
      end('The browser blocked the window of Google. Allow it and try again.');
  });
}
