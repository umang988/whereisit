import { createUploadSchema, MAX_UPLOAD_BYTES } from './media';
import { createRequestSchema, listRequestsQuerySchema } from './requests';

const valid = {
  clientRef: '0193a000-0000-7000-8000-0000000000c1',
  title: 'Tailor who can alter a blazer by Friday',
  localityId: '0193a000-0000-7000-8000-000000000011',
  urgency: 'this_week',
};

describe('createRequestSchema', () => {
  it('fills the optional fields and leaves the category to the API', () => {
    expect(createRequestSchema.parse(valid)).toEqual({
      ...valid,
      body: null,
      budgetInr: null,
      photoId: null,
    });
  });

  it('tidies spaces in the title and keeps paragraphs in the details', () => {
    const parsed = createRequestSchema.parse({
      ...valid,
      title: '  Tailor   who can\talter a blazer ',
      body: '  First line  \r\n\r\n\r\n\r\nSecond   line \n',
    });
    expect(parsed.title).toBe('Tailor who can alter a blazer');
    expect(parsed.body).toBe('First line\n\nSecond line');
  });

  it('treats blank details as none', () => {
    expect(createRequestSchema.parse({ ...valid, body: ' \n ' }).body).toBeNull();
  });

  it('keeps an explicit "no category" apart from "suggest one"', () => {
    expect(createRequestSchema.parse({ ...valid, categoryId: null }).categoryId).toBeNull();
    expect(createRequestSchema.parse(valid).categoryId).toBeUndefined();
  });

  it.each([
    [{ title: 'Too short' }, 'title'],
    [{ title: `${'x'.repeat(141)}` }, 'title'],
    [{ title: '   a     b   c   ' }, 'title'],
    [{ body: 'x'.repeat(2001) }, 'body'],
    [{ urgency: 'tomorrow' }, 'urgency'],
    [{ budgetInr: 0 }, 'budgetInr'],
    [{ budgetInr: 450.5 }, 'budgetInr'],
    [{ budgetInr: 20_000_000 }, 'budgetInr'],
    [{ localityId: 'baner' }, 'localityId'],
    [{ clientRef: undefined }, 'clientRef'],
    [{ photoId: 'photo.jpg' }, 'photoId'],
  ])('rejects %j', (change, path) => {
    const result = createRequestSchema.safeParse({ ...valid, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain(path);
  });
});

describe('listRequestsQuerySchema', () => {
  it('coerces the limit and defaults it', () => {
    expect(listRequestsQuerySchema.parse({ localityId: valid.localityId })).toEqual({
      localityId: valid.localityId,
      limit: 20,
    });
    expect(listRequestsQuerySchema.parse({ localityId: valid.localityId, limit: '5' }).limit).toBe(5);
    expect(listRequestsQuerySchema.safeParse({ localityId: valid.localityId, limit: '500' }).success).toBe(
      false,
    );
  });
});

describe('createUploadSchema', () => {
  it('accepts a photo within the size limit', () => {
    expect(
      createUploadSchema.safeParse({ purpose: 'request_photo', contentType: 'image/jpeg', byteSize: 1 })
        .success,
    ).toBe(true);
  });

  it.each([
    { purpose: 'request_photo', contentType: 'image/heic', byteSize: 100 },
    { purpose: 'request_photo', contentType: 'image/svg+xml', byteSize: 100 },
    { purpose: 'request_photo', contentType: 'image/jpeg', byteSize: 0 },
    { purpose: 'request_photo', contentType: 'image/jpeg', byteSize: MAX_UPLOAD_BYTES + 1 },
    { purpose: 'banner', contentType: 'image/jpeg', byteSize: 100 },
  ])('rejects %j', (input) => {
    expect(createUploadSchema.safeParse(input).success).toBe(false);
  });
});
