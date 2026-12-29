import { Component, inject, input } from '@angular/core';
import { Block } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { AssistantBlockComponent } from '../assistant-block/assistant-block.component';
import { BoardBlockComponent } from '../board-block/board-block.component';
import { CalendarBlockComponent } from '../calendar-block/calendar-block.component';
import { ChartBlockComponent } from '../chart-block/chart-block.component';
import { ChecklistBlockComponent } from '../checklist-block/checklist-block.component';
import { DiaryBlockComponent } from '../diary-block/diary-block.component';
import { EmbedBlockComponent } from '../embed-block/embed-block.component';
import { CounterBlockComponent } from '../counter-block/counter-block.component';
import { FocusBlockComponent } from '../focus-block/focus-block.component';
import { FocusStatsBlockComponent } from '../focus-stats-block/focus-stats-block.component';
import { KaizenBlockComponent } from '../kaizen-block/kaizen-block.component';
import { GalleryBlockComponent } from '../gallery-block/gallery-block.component';
import { HabitsBlockComponent } from '../habits-block/habits-block.component';
import { NoteBlockComponent } from '../note-block/note-block.component';
import { InsightsBlockComponent } from '../insights-block/insights-block.component';
import { NotebookBlockComponent } from '../notebook-block/notebook-block.component';
import { SleepBlockComponent } from '../sleep-block/sleep-block.component';
import { SavingsBlockComponent } from '../savings-block/savings-block.component';
import { StatBlockComponent } from '../stat-block/stat-block.component';
import { TableBlockComponent } from '../table-block/table-block.component';
import { TodayBlockComponent } from '../today-block/today-block.component';

/** Picks the component for a block type. A new block type is one more case here. */
@Component({
  selector: 'app-block-host',
  imports: [AssistantBlockComponent, BoardBlockComponent, CalendarBlockComponent, ChartBlockComponent, ChecklistBlockComponent, CounterBlockComponent, DiaryBlockComponent, EmbedBlockComponent, FocusBlockComponent, FocusStatsBlockComponent, GalleryBlockComponent, HabitsBlockComponent, InsightsBlockComponent, KaizenBlockComponent, NoteBlockComponent, NotebookBlockComponent, SavingsBlockComponent, SleepBlockComponent, StatBlockComponent, TableBlockComponent, TodayBlockComponent],
  templateUrl: './block-host.component.html',
  styleUrl: './block-host.component.scss',
  host: { class: 'block min-w-0' },
})
export class BlockHostComponent {
  readonly session = inject(PlannerStore).session;
  readonly block = input.required<Block>();
}
