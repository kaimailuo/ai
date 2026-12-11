import { createContext } from 'react';
import type { TaskCancellationScope } from '../shared/task-control';

export const TaskCancellationContext = createContext<TaskCancellationScope | null>(null);
