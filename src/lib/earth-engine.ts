import ee from '@google/earthengine';

// Promisify the ee.data.authenticateViaPrivateKey and ee.initialize functions
const authenticate = (key: any) =>
  new Promise<void>((resolve, reject) => {
    ee.data.authenticateViaPrivateKey(
      key,
      () => resolve(),
      (err: string) => reject(new Error(err))
    );
  });

const initialize = () =>
  new Promise<void>((resolve, reject) => {
    ee.initialize(
      null,
      null,
      () => resolve(),
      (err: string) => reject(new Error(err))
    );
  });

// Wraps a single ee.evaluate() call with retries + exponential backoff, since Earth Engine's
// own generic "Please try again" error is a transient/timeout signal, not a fatal one.
export function evaluateWithRetry(eeObject: any, description: string, retries = 3): Promise<any> {
  return new Promise((resolve, reject) => {
    const attempt = (remaining: number) => {
      eeObject.evaluate((result: any, error: any) => {
        if (error) {
          if (remaining > 0) {
            const delayMs = (retries - remaining + 1) * 1500;
            setTimeout(() => attempt(remaining - 1), delayMs);
            return;
          }
          reject(new Error(`Earth Engine Error during ${description}: ${error}`));
          return;
        }
        resolve(result);
      });
    };
    attempt(retries);
  });
}

/** Signs in with the service account. Call before using `ee`. */
export async function connectEarthEngine(): Promise<void> {
  const creds = process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON;
  if (!creds) {
    throw new Error(
      'GOOGLE_APPLICATION_CREDENTIALS_JSON environment variable not set. Please provide service account credentials in your .env file.'
    );
  }
  const privateKey = JSON.parse(creds);
  if (privateKey.private_key) {
    // Fix literal \n strings in the environment variable JSON
    privateKey.private_key = privateKey.private_key.replace(/\\n/g, '\n');
  }

  await authenticate(privateKey);
  await initialize();
}
