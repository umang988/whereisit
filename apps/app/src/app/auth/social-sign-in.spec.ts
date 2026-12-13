import { availableProviders } from './social-sign-in';

const none = {
  google: { webClientId: '', iosClientId: '' },
  apple: { ios: false, webServicesId: '', webRedirectUrl: '' },
};
const all = {
  google: { webClientId: 'web.apps.googleusercontent.com', iosClientId: 'ios.apps.googleusercontent.com' },
  apple: { ios: true, webServicesId: 'com.whereisit.web', webRedirectUrl: 'https://example.com/apple' },
};

describe('availableProviders', () => {
  it('shows only the email code until the IDs are set', () => {
    for (const platform of ['web', 'android', 'ios'] as const) {
      expect(availableProviders(platform, none)).toEqual({ google: false, apple: false });
    }
  });

  it('offers Apple on iOS and the web, never on Android', () => {
    expect(availableProviders('ios', all)).toEqual({ google: true, apple: true });
    expect(availableProviders('web', all)).toEqual({ google: true, apple: true });
    expect(availableProviders('android', all)).toEqual({ google: true, apple: false });
  });

  it('shows Google on iOS only alongside Apple (App Store rule)', () => {
    const noApple = { ...all, apple: { ...all.apple, ios: false } };
    expect(availableProviders('ios', noApple)).toEqual({ google: false, apple: false });
  });
});
