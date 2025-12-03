// server/src/main.ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

app.enableCors({
    origin: '*', // Pour le dev, on accepte tout le monde. En prod, on mettra l'URL du site.
  });

  // Configuration de Swagger (La documentation API)
  const config = new DocumentBuilder()
    .setTitle('GameLife API')
    .setDescription('L API pour gérer les jeux, les utilisateurs et le coaching')
    .setVersion('1.0')
    .build();
  
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document); // La doc sera sur /api

  await app.listen(3000);
}
bootstrap();
