import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationAccessGuard } from '../common/guards/organization-access.guard';
import { CreateWorkerDto } from './dto/create-worker.dto';
import { SendReminderDto } from './dto/send-reminder.dto';
import { UpdateWorkerDto } from './dto/update-worker.dto';
import { WorkersService } from './workers.service';

@UseGuards(JwtAuthGuard, OrganizationAccessGuard)
@Controller('organizations/:organizationId/workers')
export class WorkersController {
  constructor(private readonly workersService: WorkersService) {}

  @Get()
  list(
    @Param('organizationId') organizationId: string,
    @Query('search') search?: string,
  ) {
    return this.workersService.list(organizationId, search);
  }

  @Post()
  create(
    @Param('organizationId') organizationId: string,
    @Body() dto: CreateWorkerDto,
  ) {
    return this.workersService.create(organizationId, dto);
  }

  @Get(':workerId')
  findOne(
    @Param('organizationId') organizationId: string,
    @Param('workerId', ParseUUIDPipe) workerId: string,
  ) {
    return this.workersService.findOne(organizationId, workerId);
  }

  @Patch(':workerId')
  update(
    @Param('organizationId') organizationId: string,
    @Param('workerId', ParseUUIDPipe) workerId: string,
    @Body() dto: UpdateWorkerDto,
  ) {
    return this.workersService.update(organizationId, workerId, dto);
  }

  @Post(':workerId/whatsapp-reminder')
  sendReminder(
    @Param('organizationId') organizationId: string,
    @Param('workerId', ParseUUIDPipe) workerId: string,
    @Body() dto: SendReminderDto,
  ) {
    return this.workersService.sendWhatsappReminder(
      organizationId,
      workerId,
      dto.message,
    );
  }

  @Delete(':workerId')
  remove(
    @Param('organizationId') organizationId: string,
    @Param('workerId', ParseUUIDPipe) workerId: string,
  ) {
    return this.workersService.remove(organizationId, workerId);
  }
}
