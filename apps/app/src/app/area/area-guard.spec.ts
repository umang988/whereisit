import { TestBed } from '@angular/core/testing';
import {
  type ActivatedRouteSnapshot,
  provideRouter,
  type RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { banerArea, MemoryStorage } from '../testing/fixtures';
import { areaRequiredGuard, safeNextUrl } from './area-guard';
import { AREA_STORAGE_KEY } from './area-store';
import { KEY_VALUE_STORAGE } from './key-value-storage';

function runGuard(storage: MemoryStorage, url: string) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: KEY_VALUE_STORAGE, useValue: storage }],
  });
  return TestBed.runInInjectionContext(() =>
    areaRequiredGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
  );
}

describe('areaRequiredGuard', () => {
  it('lets people with an area through', async () => {
    const storage = new MemoryStorage({ [AREA_STORAGE_KEY]: JSON.stringify(banerArea) });
    expect(await runGuard(storage, '/home')).toBe(true);
  });

  it('sends people without an area to the picker, then on to where they were going', async () => {
    const result = await runGuard(new MemoryStorage(), '/explore');
    expect(result).toBeInstanceOf(UrlTree);
    expect((result as UrlTree).toString()).toBe('/welcome?next=%2Fexplore');
  });
});

describe('safeNextUrl', () => {
  it.each([
    ['/profile', '/profile'],
    ['/requests/123?from=share', '/requests/123?from=share'],
    [undefined, '/home'],
    ['', '/home'],
    ['https://evil.example', '/home'],
    ['//evil.example/path', '/home'],
    ['/\\evil.example', '/home'],
    ['/welcome', '/home'],
    ['/area?next=/area', '/home'],
  ])('%j continues to %s', (next, expected) => {
    expect(safeNextUrl(next)).toBe(expected);
  });
});
