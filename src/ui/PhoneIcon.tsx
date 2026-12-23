/** Line icons of the phone's dock (own drawings). */
const PATHS = {
  Map: 'M12 21 C8 16 5.500 13 5.500 9.500 a6.500 6.500 0 0 1 13 0 C18.500 13 16 16 12 21 Z M12 12 a2.500 2.500 0 1 0 0 -5 a2.500 2.500 0 0 0 0 5 Z',
  Timetable:
    'M4.500 6.500 h15 v13 h-15 Z M4.500 10.500 h15 M8.500 4 v4 M15.500 4 v4 M8 14 h3 M13.500 14 h3 M8 17 h3',
  Messages:
    'M4.500 5.500 h15 v10.500 h-8.500 l-4 3.500 v-3.500 h-2.500 Z M8 9.500 h8 M8 12.500 h5',
  Tasks:
    'M9.500 6.500 h10 M9.500 12 h10 M9.500 17.500 h10 M4 6.500 l1.300 1.300 l2.200 -2.600 M4 12 l1.300 1.300 l2.200 -2.600 M4.500 17.500 h2.500',
  Games:
    'M12 4 a8 8 0 1 0 0 16 a8 8 0 0 0 0 -16 Z M12 8.500 l3.300 2.400 l-1.300 3.900 h-4 l-1.300 -3.900 Z M12 4 v4.500 M15.300 10.900 l4.200 -1.400 M14 14.800 l2.700 3.700 M10 14.800 l-2.700 3.700 M8.700 10.900 l-4.200 -1.400',
  Apps: 'M5 5 h5 v5 h-5 Z M14 5 h5 v5 h-5 Z M5 14 h5 v5 h-5 Z M14 14 h5 v5 h-5 Z',
  Settings:
    'M4 7.500 h9 M17 7.500 h3 M15 5.500 v4 M4 16.500 h3 M11 16.500 h9 M9 14.500 v4',
} as const;

export function PhoneIcon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      className="phone-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
