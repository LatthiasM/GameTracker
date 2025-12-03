import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // --- CORRECTION DU PROBLEME CORS ---
  app.enableCors({
    origin: true, // Accepte tout le monde (localhost:3000, localhost:3001, etc.)
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });
  // -----------------------------------

  const config = new DocumentBuilder()
    .setTitle('GameLife API')
    .setDescription('LAPI pour gérer les jeux')
    .setVersion('1.0')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  await app.listen(3000);
}
bootstrap();
