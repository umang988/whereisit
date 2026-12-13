import sharp from 'sharp';
import { NotAnImageError, processImage } from './image-processing';

/** True when EXIF data holds a GPS directory (the GPSInfo pointer, tag 0x8825, either byte order). */
function hasGpsDirectory(exif: Buffer | undefined): boolean {
  return !!exif && (exif.includes(Buffer.from([0x88, 0x25])) || exif.includes(Buffer.from([0x25, 0x88])));
}

/** A phone-like JPEG: landscape pixels, rotated by EXIF, with a camera, a GPS position and a comment. */
async function phonePhoto(width = 2400, height = 1800): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#3a7' } })
    .jpeg()
    .withMetadata({ orientation: 6 }) // "rotate 90° clockwise to view"
    .withExifMerge({
      IFD0: { Make: 'TestPhone', Model: 'Model 1', ImageDescription: 'my flat' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '18/1 33/1 3240/100',
        GPSLongitudeRef: 'E',
        GPSLongitude: '73/1 47/1 1248/100',
      },
    })
    .toBuffer();
}

describe('processImage', () => {
  it('drops EXIF, including GPS, and turns the photo the right way up', async () => {
    const input = await phonePhoto();
    const before = await sharp(input).metadata();
    expect(before.exif?.toString('latin1')).toContain('TestPhone');
    expect(hasGpsDirectory(before.exif)).toBe(true);
    expect(before.orientation).toBe(6);

    const output = await processImage(input, 'request_photo');
    const after = await sharp(output.data).metadata();
    expect(after.format).toBe('webp');
    expect(after.exif).toBeUndefined();
    expect(after.xmp).toBeUndefined();
    expect(after.iptc).toBeUndefined();
    expect(after.orientation).toBeUndefined();
    const raw = output.data.toString('latin1');
    for (const trace of ['Exif', 'TestPhone', 'my flat']) expect(raw).not.toContain(trace);

    // 2400×1800 rotated is 1800×2400, then fitted inside 1600×1600.
    expect({ width: output.width, height: output.height }).toEqual({ width: 1200, height: 1600 });
    expect({ width: after.width, height: after.height }).toEqual({ width: 1200, height: 1600 });
    expect(output.contentType).toBe('image/webp');
  });

  it('leaves a small photo its size', async () => {
    const small = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#fff' } })
      .png()
      .toBuffer();
    const output = await processImage(small, 'request_photo');
    expect({ width: output.width, height: output.height }).toEqual({ width: 640, height: 480 });
  });

  it('crops a profile photo square', async () => {
    const output = await processImage(await phonePhoto(), 'avatar');
    expect({ width: output.width, height: output.height }).toEqual({ width: 512, height: 512 });
    expect((await sharp(output.data).metadata()).exif).toBeUndefined();
  });

  it('accepts WebP', async () => {
    const webp = await sharp({ create: { width: 10, height: 10, channels: 4, background: '#0000' } })
      .webp()
      .toBuffer();
    await expect(processImage(webp, 'request_photo')).resolves.toMatchObject({ width: 10 });
  });

  it.each([
    ['text', Buffer.from('definitely not an image')],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')],
    ['a truncated JPEG', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00])],
  ])('refuses %s', async (_, input) => {
    await expect(processImage(input, 'request_photo')).rejects.toBeInstanceOf(NotAnImageError);
  });

  it('refuses a GIF, whatever it is called', async () => {
    const gif = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#000' } })
      .gif()
      .toBuffer();
    await expect(processImage(gif, 'request_photo')).rejects.toBeInstanceOf(NotAnImageError);
  });
});
