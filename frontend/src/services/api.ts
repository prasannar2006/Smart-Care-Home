export type User = { id: string; name: string; email: string; role: "ADMIN" | "DOCTOR" | "NURSE" | "FAMILY" | "RESIDENT"; status?: "ACTIVE" | "INACTIVE"; createdAt?: string };
export type Room = { id: string; number: string; wing: string; capacity: number; occupied?: number; residents?: Resident[] };
export type Resident = { id: string; firstName: string; lastName: string; email: string | null; phone: string | null; dateOfBirth: string | null; gender: string | null; status: "ACTIVE" | "INACTIVE"; careNote: string | null; roomId: string | null; room?: Pick<Room, "id" | "number" | "wing"> | null; admissionDate?: string };
export type Activity = { id: string; action: string; entity: string; summary: string; createdAt: string; actor?: { name: string } | null };
export type CareTask = { id: string; type: "APPOINTMENT" | "CLINICAL_REVIEW" | "CARE_PLAN_REVIEW" | "CARE_TASK" | "HANDOVER"; title: string; details: string | null; status: "UPCOMING" | "IN_PROGRESS" | "COMPLETED"; dueAt: string | null; shift: string | null; resident?: Pick<Resident, "id" | "firstName" | "lastName" | "careNote"> & { room: { number: string; wing: string } | null } | null; assignedTo?: { name: string } | null };
export type Dashboard = { metrics: { residents: number; staff: number; rooms: number; occupiedRooms: number; accounts: number; auditEvents: number }; residentsNeedingAttention: Resident[]; unassignedResidents: Resident[]; recentActivity: Activity[]; rooms: Room[] };
export type DoctorDashboard = { metrics: { residents: number; appointmentsToday: number; clinicalReviews: number; carePlansDue: number }; assignedResidents: Resident[]; appointmentsToday: CareTask[]; clinicalReviews: CareTask[]; carePlans: CareTask[]; alerts: CareTask[] };
export type NursingDashboard = { metrics: { residentsInCare: number; teamOnShift: number; tasksRemaining: number; nextHandoverAt: string | null }; residents: Resident[]; tasks: CareTask[]; team: User[]; handovers: CareTask[] };
const API = "";
export const getToken = () => localStorage.getItem("smartcare-token");
export const setToken = (value: string | null) => value ? localStorage.setItem("smartcare-token", value) : localStorage.removeItem("smartcare-token");

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const response = await fetch(`${API}/api${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token) { setToken(null); window.dispatchEvent(new Event("smartcare:logout")); }
    throw new Error(body.error || "The request could not be completed.");
  }
  return body as T;
}
