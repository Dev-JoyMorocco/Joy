import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TransportType } from './entities/transport-type.entity';
import { CreateTransportTypeDto } from './dto/create-transport-type.dto';
import { UpdateTransportTypeDto } from './dto/update-transport-type.dto';
import { Order } from '../orders/entities/order.entity';

@Injectable()
export class TransportTypesService {
  constructor(
    @InjectRepository(TransportType)
    private transportTypesRepository: Repository<TransportType>,
  ) {}

  async create(createDto: CreateTransportTypeDto) {
    const existing = await this.transportTypesRepository.findOne({
      where: { code: createDto.code },
    });

    if (existing) {
      throw new ConflictException(
        `Transport with code '${createDto.code}' already exists`,
      );
    }

    const transport = this.transportTypesRepository.create(createDto);
    return await this.transportTypesRepository.save(transport);
  }

  async findAll() {
    return await this.transportTypesRepository.find({
      order: { code: 'ASC' },
    });
  }

  async findActive() {
    return await this.transportTypesRepository.find({
      where: { isActive: true },
      order: { code: 'ASC' },
    });
  }

  // ⭐ NEW: Get single transport type
  async findOne(id: string) {
    const transport = await this.transportTypesRepository.findOne({
      where: { id },
    });
    if (!transport) {
      throw new NotFoundException('Transport type not found');
    }
    return transport;
  }

  async update(id: string, updateDto: UpdateTransportTypeDto) {
    const transport = await this.transportTypesRepository.findOne({
      where: { id },
    });
    if (!transport) {
      throw new NotFoundException('Transport type not found');
    }

    // `code` is the key that orders and driver accounts refer to this company
    // by. Changing it is a rename: orders.transport and users.assignedTransportCode
    // follow automatically, because both are foreign keys declared ON UPDATE
    // CASCADE (see the AddReferentialIntegrity migration). What the database
    // cannot do is tell us the new code is already taken in a way anyone can
    // read, so check that first rather than surfacing a raw constraint error.
    const newCode = updateDto.code?.trim();
    if (newCode && newCode !== transport.code) {
      const taken = await this.transportTypesRepository.findOne({
        where: { code: newCode },
      });
      if (taken) {
        throw new ConflictException(
          `Another transport company already uses the code "${newCode}". Codes must be unique.`,
        );
      }
      updateDto = { ...updateDto, code: newCode };
    }

    Object.assign(transport, updateDto);
    return await this.transportTypesRepository.save(transport);
  }

  async remove(id: string) {
    const transport = await this.transportTypesRepository.findOne({
      where: { id },
    });
    if (!transport) {
      throw new NotFoundException('Transport type not found');
    }

    // The database now refuses to delete a company whose code is still on an
    // order (ON DELETE RESTRICT), which would otherwise arrive as an opaque 500.
    // Count the orders and say what to do instead.
    const inUse = await this.transportTypesRepository.manager.count(Order, {
      where: { transport: transport.code },
    });

    if (inUse > 0) {
      throw new ConflictException(
        `"${transport.code}" is assigned to ${inUse} order(s) and cannot be deleted — ` +
          `that would erase the record of who drove them. ` +
          `Switch it off instead: an inactive company disappears from the pickers ` +
          `while its history stays intact.`,
      );
    }

    await this.transportTypesRepository.remove(transport);
    return { message: 'Transport type deleted successfully' };
  }
}