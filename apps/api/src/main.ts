import 'reflect-metadata';
import express, { type NextFunction, type Request, type Response } from 'express';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { getVnsgEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = getVnsgEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  // 1. Trust Proxy cho Render Load Balancer để đọc chính xác IP thật cho Rate Limit & Watermark
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.disable('x-powered-by');

  // 2. Giới hạn dung lượng payload chống DoS & lưu rawBody phục vụ xác thực HMAC-SHA256
  app.use(
    express.json({
      limit: env.REQUEST_BODY_LIMIT,
      verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ limit: env.REQUEST_BODY_LIMIT, extended: true }));

  app.setGlobalPrefix('api/v1');

  // 3. Strict CORS Allowlist (tuyệt đối không dùng wildcard '*')
  const allowedOriginSet = new Set(env.resolvedAllowedOrigins);
  app.enableCors({
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
      if (!origin || allowedOriginSet.has(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error(`CORS_ORIGIN_DENIED: ${origin}`), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Idempotency-Key',
      'X-VNSG-Internal-Signature',
      'X-VNSG-Timestamp',
    ],
  });

  // 4. API Security Headers
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  // 5. Chỉ mở Swagger UI ngoài môi trường Production
  if (env.NODE_ENV !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('VALUOS-VN API')
      .setDescription('Hệ điều hành Thẩm định giá Chuẩn Pháp lý & Tự động hóa Việt Nam')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  // 6. Chống Slowloris Attack bằng giới hạn Timeout ở tầng HTTP Server
  const httpServer = app.getHttpServer();
  httpServer.headersTimeout = 15_000;
  httpServer.keepAliveTimeout = 65_000;
  httpServer.requestTimeout = env.REQUEST_TIMEOUT_MS;

  await app.listen(env.PORT);
}

void bootstrap();
