import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Module,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { createUploadSchema, type MediaDto, type MediaUploadDto } from '@whereisit/shared-models';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { API_PREFIX } from '../app/configure-app';
import type { AuthUser } from '../auth/access-tokens';
import { CurrentUser, Public } from '../auth/auth.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ENV, type Env } from '../config/env';
import { MediaService } from './media.service';
import {
  LocalDiskStorage,
  ObjectStorage,
  PUBLIC_CACHE_CONTROL,
  S3Storage,
} from './object-storage';

const mediaIdPipe = new ZodValidationPipe(z.uuid());

@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  /** A signed URL to upload one image to. Then PUT the file there and call complete. */
  @Post('uploads')
  @HttpCode(201)
  createUpload(
    @CurrentUser() caller: AuthUser,
    @Body(new ZodValidationPipe(createUploadSchema)) body: z.output<typeof createUploadSchema>,
  ): Promise<MediaUploadDto> {
    return this.media.createUpload(caller.id, body);
  }

  /** Checks and processes the uploaded image, and answers with its public copy. */
  @Post(':id/complete')
  @HttpCode(200)
  complete(
    @CurrentUser() caller: AuthUser,
    @Param('id', mediaIdPipe) id: string,
  ): Promise<MediaDto> {
    return this.media.complete(caller.id, id);
  }
}

/**
 * Development only, with `MEDIA_STORAGE=local`: stands in for the bucket.
 * Takes uploads at the signed URLs `LocalDiskStorage` hands out, and serves
 * processed images. Answers 404 with any other storage.
 */
@Public()
@Controller('media/local')
export class LocalMediaController {
  constructor(private readonly storage: ObjectStorage) {}

  @Put('uploads/:id')
  @HttpCode(200)
  async upload(
    @Param('id') id: string,
    @Query() query: Record<string, string | undefined>,
    @Req() req: Request,
  ): Promise<void> {
    const storage = this.local();
    const key = `uploads/${id}`;
    const grant = {
      type: query['type'] ?? '',
      size: Number(query['size']),
      expires: Number(query['expires']),
      signature: query['signature'] ?? '',
    };
    if (
      !Number.isSafeInteger(grant.size) ||
      !storage.allowsUpload(key, grant, req.headers['content-type'] ?? '')
    ) {
      // As S3 answers a bad or expired signature.
      throw new ForbiddenException('This upload link is not valid, or has expired.');
    }
    const body = await readBody(req, grant.size);
    if (!body || body.length !== grant.size) {
      throw new BadRequestException('The upload must be exactly the size it was signed for.');
    }
    await storage.write(key, body);
  }

  @Get('m/:file')
  async file(@Param('file') file: string, @Res() res: Response): Promise<void> {
    const storage = this.local();
    let image: Buffer;
    try {
      // Sent from memory: res.sendFile refuses paths through a dot folder such as .data.
      image = await storage.read(`m/${file}`);
    } catch {
      throw new NotFoundException(); // not a processed image's name, or not there
    }
    res.setHeader('Cache-Control', PUBLIC_CACHE_CONTROL);
    res.type('image/webp');
    res.send(image);
  }

  private local(): LocalDiskStorage {
    if (!(this.storage instanceof LocalDiskStorage)) throw new NotFoundException();
    return this.storage;
  }
}

/** The request body, or null once it passes `maxBytes`. */
async function readBody(req: Request, maxBytes: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    total += chunk.length;
    if (total > maxBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Uploads and processed images (ADR-012). Owns the `media` table. */
@Module({
  controllers: [MediaController, LocalMediaController],
  providers: [
    MediaService,
    {
      provide: ObjectStorage,
      inject: [ENV],
      useFactory: (env: Env): ObjectStorage =>
        env.MEDIA_STORAGE === 's3'
          ? new S3Storage({
              bucket: env.S3_BUCKET,
              region: env.AWS_REGION,
              endpoint: env.S3_ENDPOINT,
              forcePathStyle: env.S3_FORCE_PATH_STYLE,
              publicBaseUrl: env.MEDIA_PUBLIC_BASE_URL,
            })
          : new LocalDiskStorage(
              env.MEDIA_LOCAL_DIR,
              env.AUTH_TOKEN_SECRET,
              `/${API_PREFIX}/media/local`,
            ),
    },
  ],
  exports: [MediaService],
})
export class MediaModule {}
