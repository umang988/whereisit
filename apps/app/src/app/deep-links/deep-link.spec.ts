import { parseDeepLink } from './deep-link';

const config = { scheme: 'whereisit', webHosts: ['whereisit.example'] };

describe('parseDeepLink', () => {
  it.each([
    ['whereisit://requests/123', '/requests/123'],
    ['whereisit:///requests/123', '/requests/123'],
    ['whereisit://home', '/home'],
    ['whereisit://', '/'],
    ['whereisit://explore?q=tailor#top', '/explore?q=tailor#top'],
    ['https://whereisit.example/places/abc-1', '/places/abc-1'],
    ['https://whereisit.example//profile/', '/profile'],
  ])('opens %s at %s', (link, path) => {
    expect(parseDeepLink(link, config)).toBe(path);
  });

  it.each([
    ['https://evil.example/requests/1'],
    ['http://whereisit.example/requests/1'],
    ['otherapp://requests/1'],
    ['javascript:alert(1)'],
    ['not a url'],
    [''],
  ])('ignores %j', (link) => {
    expect(parseDeepLink(link, config)).toBeNull();
  });

  it('ignores every https link until a web host is configured', () => {
    expect(
      parseDeepLink('https://whereisit.example/home', { scheme: 'whereisit', webHosts: [] }),
    ).toBeNull();
  });
});
