import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { preloadRegularFace, REGULAR_FACE } from './regular-face';

/** The fonts the document asks for with itself, in order. */
function fontRequests(): Element[] {
  return Array.from(document.head.querySelectorAll('link[rel="preload"][as="font"]'));
}

describe('preloadRegularFace', () => {
  afterEach(() => {
    document.head.querySelectorAll('link[rel="preload"], base').forEach((link) => link.remove());
    TestBed.resetTestingModule();
  });

  it('writes the regular face into the document the build renders, once, ahead of <base>', () => {
    const base = document.createElement('base');
    base.setAttribute('href', '/');
    document.head.append(base);
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    TestBed.runInInjectionContext(() => preloadRegularFace());
    TestBed.runInInjectionContext(() => preloadRegularFace());

    const requests = fontRequests();
    expect(requests.map((link) => link.getAttribute('href'))).toEqual([REGULAR_FACE]);
    // A font is fetched in CORS mode, so a request without crossorigin would go unused.
    expect(requests[0].getAttribute('type')).toBe('font/woff2');
    expect(requests[0].hasAttribute('crossorigin')).toBe(true);
    expect(requests[0].nextElementSibling).toBe(base);
    expect(REGULAR_FACE).toBe('/fonts/ibm-plex/IBMPlexSans-Regular.woff2');
  });

  it('asks for nothing in the browser: the shell every signed-in page starts from asks for no face', () => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'browser' }] });
    TestBed.runInInjectionContext(() => preloadRegularFace());

    expect(fontRequests()).toEqual([]);
  });
});
