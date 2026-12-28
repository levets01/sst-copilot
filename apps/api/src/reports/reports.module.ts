import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { PdfModule } from '../pdf/pdf.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { ReportProcessingProcessor } from './report-processing.processor';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [AiModule, PdfModule, WhatsappModule],
  controllers: [ReportsController],
  providers: [ReportsService, ReportProcessingProcessor],
})
export class ReportsModule {}
