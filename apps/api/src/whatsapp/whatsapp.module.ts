import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { PdfModule } from '../pdf/pdf.module';
import { WhatsappSimulationController } from './whatsapp-simulation.controller';
import { WhatsappSimulationService } from './whatsapp-simulation.service';
import { WhatsappController } from './whatsapp.controller';
import { SAFETY_REPORTS_QUEUE, WhatsappService } from './whatsapp.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: SAFETY_REPORTS_QUEUE,
    }),
    PdfModule,
  ],
  controllers: [WhatsappController, WhatsappSimulationController],
  providers: [WhatsappService, WhatsappSimulationService],
  exports: [WhatsappService, WhatsappSimulationService, BullModule],
})
export class WhatsappModule {}
