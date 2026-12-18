import { BadRequestException, Body, Controller, Get, Injectable, Put } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsString } from 'class-validator';
import { Repository } from 'typeorm';
import { CurrentUser } from './auth.js';
import { OffidiaDoc, User } from './entities.js';

const DOC_ROW_ID = 1;

class SaveOffidiaDocDto {
  @IsString() content: string;
}

@Injectable()
export class DocsService {
  constructor(
    @InjectRepository(OffidiaDoc) private docs: Repository<OffidiaDoc>,
  ) {}

  async getDocument() {
    const row = await this.docs.findOneBy({ id: DOC_ROW_ID });
    if (!row) return { content: null, rev: 0, updatedAt: null };
    return { content: row.content, rev: row.rev, updatedAt: row.updatedAt.toISOString() };
  }

  async saveDocument(content: string, user: User) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new BadRequestException('Invalid Offidia document JSON');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new BadRequestException('Offidia document must be a JSON object');
    }

    const existing = await this.docs.findOneBy({ id: DOC_ROW_ID });
    const now = new Date();
    const rev = (existing?.rev ?? 0) + 1;
    await this.docs.save({
      id: DOC_ROW_ID,
      content,
      rev,
      updatedById: user.id,
      updatedAt: now,
    });
    return { rev, updatedAt: now.toISOString() };
  }
}

@Controller('docs')
export class DocsController {
  constructor(private service: DocsService) {}

  @Get('document')
  getDocument() {
    return this.service.getDocument();
  }

  @Put('document')
  saveDocument(@Body() dto: SaveOffidiaDocDto, @CurrentUser() user: User) {
    return this.service.saveDocument(dto.content, user);
  }
}
