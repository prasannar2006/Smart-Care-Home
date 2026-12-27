import type { CareEntry } from './CareEntryCard';
import type { DemoShift } from './demoShifts';

const residents = [
  { id: 'r1', firstName: 'Kamala', lastName: 'Sharma', room: { number: 'A-101', wing: 'Garden wing' } },
  { id: 'r2', firstName: 'Hari Prasad', lastName: 'Adhikari', room: { number: 'B-204', wing: 'Riverside wing' } },
  { id: 'r3', firstName: 'Laxmi', lastName: 'Karki', room: { number: 'A-102', wing: 'Garden wing' } },
];
const tasks = [
  { id: 't1', shiftId: 'day', title: 'Morning care check in', type: 'CARE_TASK', status: 'UPCOMING', dueAt: new Date(Date.now() + 1800000).toISOString(), resident: residents[0] },
  { id: 't2', shiftId: 'day', title: 'Record routine observations', type: 'CARE_TASK', status: 'IN_PROGRESS', dueAt: new Date(Date.now() + 3600000).toISOString(), resident: residents[1] },
  { id: 't3', shiftId: 'evening', title: 'Evening care check in', type: 'CARE_TASK', status: 'UPCOMING', dueAt: new Date(Date.now() + 1800000).toISOString(), resident: residents[1] },
  { id: 't4', shiftId: 'evening', title: 'Prepare shift handover', type: 'CARE_TASK', status: 'UPCOMING', dueAt: new Date(Date.now() + 3600000).toISOString(), resident: residents[0] },
  { id: 't5', shiftId: 'night', title: 'Night care check in', type: 'CARE_TASK', status: 'UPCOMING', dueAt: new Date(Date.now() + 1800000).toISOString(), resident: residents[2] },
  { id: 't6', shiftId: 'night', title: 'Record overnight observations', type: 'CARE_TASK', status: 'UPCOMING', dueAt: new Date(Date.now() + 3600000).toISOString(), resident: residents[0] },
];
const assistance = [
  { id: 'h1', status: 'OPEN', message: 'Help getting to the common room.', resident: residents[2] },
];
const entries: (CareEntry & { residentId: string; shared: boolean })[] = [
  { id: 'e1', residentId: 'r1', activity: 'Morning check in', note: 'Routine check in recorded.',
    systolic: null, diastolic: null, pulse: 72, temperature: 36.6, oxygen: null,
    createdAt: new Date().toISOString(), shared: true },
];

// This adapter keeps the standalone preview useful without connecting to a live care system.
export function createDemoCareRequest(shift: DemoShift) {
  return async function demoCareRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const url = new URL(path, 'http://preview.local');
  let result: unknown;
  if (method === 'GET' && url.pathname === '/nursing/dashboard') {
    result = { residents: [...residents], tasks: tasks.filter(task => task.shiftId === shift.id && task.status !== 'COMPLETED') };
  } else if (method === 'GET' && url.pathname === '/nursing/assistance-requests') {
    result = { requests: [...assistance] };
  } else if (method === 'GET' && url.pathname === '/nursing/care-observations') {
    result = { entries: entries.filter(entry => entry.residentId === url.searchParams.get('residentId')) };
  } else if (method === 'POST' && url.pathname === '/nursing/care-observations') {
    const data = body as Partial<CareEntry> & { residentId?: string; shared?: boolean };
    if (!residents.some(resident => resident.id === data.residentId) || !data.activity?.trim()) throw new Error('Choose a resident and activity.');
    const entry = {
      id: 'entry-' + Date.now() + '-' + entries.length, residentId: data.residentId!,
      activity: data.activity, note: data.note || null, systolic: data.systolic ?? null,
      diastolic: data.diastolic ?? null, pulse: data.pulse ?? null, temperature: data.temperature ?? null,
      oxygen: data.oxygen ?? null, shared: data.shared ?? false, createdAt: new Date().toISOString(),
    };
    entries.unshift(entry); result = { entry };
  } else {
    const taskMatch = url.pathname.match(/^\/nursing\/tasks\/([^/]+)\/status$/);
    const helpMatch = url.pathname.match(/^\/nursing\/assistance-requests\/([^/]+)$/);
    if (method === 'PATCH' && taskMatch) {
      const task = tasks.find(item => item.id === taskMatch[1] && item.shiftId === shift.id);
      if (!task) throw new Error('Task not found.');
      task.status = 'COMPLETED';
      result = { task };
    } else if (method === 'PATCH' && helpMatch) {
      const item = assistance.find(request => request.id === helpMatch[1]);
      if (!item) throw new Error('Request not found.');
      item.status = (body as { status: string }).status;
      if (item.status === 'RESOLVED') assistance.splice(assistance.indexOf(item), 1);
      result = { request: item };
    } else throw new Error('This action is unavailable in the preview.');
  }
  return result as T;
  };
}
