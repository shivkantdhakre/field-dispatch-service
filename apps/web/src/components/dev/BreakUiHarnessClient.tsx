'use client';

import { useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, Languages } from 'lucide-react';
import {
  EmptyFilterIllustration,
  NoAlertsIllustration,
  NoJobsIllustration,
  NoPartsIllustration,
} from '@/components/illustrations/DispatchVisuals';
import {
  PriorityBadge,
  StatusBadge,
  shortJobRef,
} from '@/components/JobBadges';
import { AnimatedBackground } from '@/components/motion/animated-background';
import { SlidingNumber } from '@/components/motion/sliding-number';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { getUserInitials, pluralizeEn } from '@/lib/format';
import type { JobPriority, JobStatus } from '@/lib/types';

type DatasetMode = 'demo' | 'worst' | 'empty' | 'one' | 'thousand';

interface StressRow {
  id: string;
  customerName: string;
  siteAddress: string;
  priority: JobPriority;
  status: JobStatus;
  durationMinutes: number;
  technicians: Array<{ id: string; name: string; email: string }>;
  note: string;
  partName: string;
  partQuantity: string;
}

const WORST_CASE_ROWS: StressRow[] = [
  {
    id: 'a900c2d8-1234-4a5b-8c9d-908172635444',
    customerName:
      'Aleksandra Wiśniewska-Kowalczyk & Nordkapp Cryogenics Consortium — Regional Bio-Containment Wing B',
    siteAddress:
      'Building-04/Suite-1190/Sector-7B-Unbroken-Identifier-Northwind-Holdings-Logistics-Corridor-Bengaluru-560025',
    priority: 'URGENT',
    status: 'ON_SITE',
    durationMinutes: 1440,
    technicians: [
      {
        id: 't1',
        name: 'Đặng Thị Ngọc Hân',
        email:
          'bartholomew.fitzgerald@northwind-industries-holdings.example.com',
      },
      {
        id: 't2',
        name: 'نور الهدى عبد الرحمن',
        email: 'ops.lead+substation.grid@fieldservice.local',
      },
    ],
    note: '<script>alert(1)</script> Verified valve pressure under thermal load. '.repeat(
      14,
    ),
    partName:
      'HVAC-CHILLER-REBUILD-MANIFOLD-SERIAL-994827162543-KIT-V2-REV-B',
    partQuantity: '99999999.99',
  },
  {
    id: 'b800c2d8-1234-4a5b-8c9d-908172635445',
    customerName: 'J',
    siteAddress: 'Unit 1',
    priority: 'LOW',
    status: 'UNASSIGNED',
    durationMinutes: 1,
    technicians: [],
    note: '',
    partName: 'W',
    partQuantity: '0.01',
  },
  {
    id: 'c700c2d8-1234-4a5b-8c9d-908172635446',
    customerName: '王秀英 精密制造有限公司 · Plant 3 Cleanroom Substation',
    siteAddress: 'Rm 402, 88 ChangAn Avenue East, District 3',
    priority: 'HIGH',
    status: 'EN_ROUTE',
    durationMinutes: 60,
    technicians: [
      {
        id: 't3',
        name: 'Jo',
        email: 'jo@dispatch.local',
      },
    ],
    note: 'Multi-script Unicode & emoji check 🔧⚡ verified safely.',
    partName: 'Gasket Ring O-14 (Élan Series)',
    partQuantity: '12.50',
  },
];

const DEMO_ROWS: StressRow[] = [
  {
    id: 'd100c2d8-1234-4a5b-8c9d-908172635441',
    customerName: 'Apex Multi-Specialty Diagnostic Care',
    siteAddress: '450 Residency Road, Bengaluru 560025',
    priority: 'URGENT',
    status: 'ON_SITE',
    durationMinutes: 60,
    technicians: [
      { id: 't1', name: 'Arjun Nair', email: 'arjun.nair@dispatch.local' },
    ],
    note: 'Isolation complete; seal test active.',
    partName: 'Brass Isolation Valve 3/4"',
    partQuantity: '1.00',
  },
  {
    id: 'd200c2d8-1234-4a5b-8c9d-908172635442',
    customerName: 'Koramangala Precision Labs',
    siteAddress: '88 80 Feet Road, Koramangala',
    priority: 'HIGH',
    status: 'UNASSIGNED',
    durationMinutes: 45,
    technicians: [],
    note: 'Compressor alignment scheduled.',
    partName: 'Drive Belt Kit B-42',
    partQuantity: '2.00',
  },
];

export function BreakUiHarnessClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode = (searchParams.get('data') as DatasetMode) || 'worst';
  const [mode, setMode] = useState<DatasetMode>(
    ['demo', 'worst', 'empty', 'one', 'thousand'].includes(initialMode)
      ? initialMode
      : 'worst',
  );
  const [rtl, setRtl] = useState(false);

  const handleModeChange = (next: DatasetMode) => {
    setMode(next);
    router.replace(`/dev/break-ui?data=${next}`, { scroll: false });
  };

  const rows: StressRow[] = useMemo(() => {
    if (mode === 'empty') return [];
    if (mode === 'one') return [WORST_CASE_ROWS[1]];
    if (mode === 'demo') return DEMO_ROWS;
    if (mode === 'thousand') {
      return Array.from({ length: 1000 }, (_, i) => ({
        ...WORST_CASE_ROWS[i % WORST_CASE_ROWS.length],
        id: `f${String(i).padStart(7, '0')}-1234-4a5b-8c9d-908172635444`,
      }));
    }
    return WORST_CASE_ROWS;
  }, [mode]);

  const metrics = useMemo(() => {
    if (mode === 'empty') return { active: 0, unassigned: 0, late: 0, total: 0 };
    if (mode === 'one') return { active: 1, unassigned: 1, late: 0, total: 1 };
    if (mode === 'thousand')
      return { active: 1284, unassigned: 340, late: 42, total: 1000 };
    if (mode === 'demo') return { active: 2, unassigned: 1, late: 1, total: 2 };
    return { active: 1284, unassigned: 999, late: 48, total: 3 };
  }, [mode]);

  const displayRows = rows.slice(0, 50);

  return (
    <div dir={rtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#FAF8F2] p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="fsd-surface flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#0B1D3A]">
              Break-UI Stress Harness (Dev Only)
            </h1>
            <p className="mt-1 text-xs text-[#475569]">
              Exercises unbreakable strings, XSS payloads, one-char labels, non-Latin scripts, extreme KPIs, empty, single-item, 1,000-row pagination slice, and RTL mirroring.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-xl border border-[#DCE6F5] bg-[#F5F8FD] p-0.5">
              <AnimatedBackground activeId={mode} className="bg-[#1D4ED8]">
                {(
                  [
                    ['demo', 'Demo'],
                    ['worst', 'Worst case'],
                    ['empty', 'Empty'],
                    ['one', 'One'],
                    ['thousand', '1,000 rows'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    data-id={key}
                    onClick={() => handleModeChange(key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      mode === key ? 'text-white' : 'text-[#475569]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </AnimatedBackground>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRtl((prev) => !prev)}
            >
              <Languages className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{rtl ? 'Switch to LTR' : 'Test RTL'}</span>
            </Button>
          </div>
        </div>

        {/* Stress Metric Strip */}
        <div className="grid grid-cols-1 divide-y divide-[#DCE6F5] overflow-hidden rounded-2xl border border-[#DCE6F5] bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <p className="text-xs font-semibold text-[#475569]">Active Queue</p>
            <p className="tabular-nums font-display mt-1 text-2xl font-extrabold text-[#0B1D3A]">
              <SlidingNumber value={metrics.active} />
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-semibold text-[#475569]">Unassigned</p>
            <p className="tabular-nums font-display mt-1 text-2xl font-extrabold text-[#0B1D3A]">
              <SlidingNumber value={metrics.unassigned} />
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-semibold text-[#991B1B]">Late Alerts</p>
            <p className="tabular-nums font-display mt-1 text-2xl font-extrabold text-[#B91C1C]">
              <SlidingNumber value={metrics.late} />
            </p>
          </div>
        </div>

        {/* Stress Data Table */}
        <Card>
          <CardHeader className="flex-row items-center justify-between border-b border-[#E8EFFA]">
            <CardTitle>
              Work Order Queue ({rows.length} {pluralizeEn(rows.length, 'row')})
            </CardTitle>
            {rows.length > 50 ? (
              <Badge variant="primary">Showing first 50 of 1,000</Badge>
            ) : null}
          </CardHeader>

          <CardContent className="p-0">
            {rows.length === 0 ? (
              <div className="flex flex-col items-center gap-4 p-8 text-center">
                <div className="flex flex-wrap justify-center gap-4">
                  <NoJobsIllustration />
                  <EmptyFilterIllustration />
                  <NoAlertsIllustration />
                  <NoPartsIllustration />
                </div>
                <p className="text-sm font-semibold text-[#0B1D3A]">
                  Zero-item stress check verified
                </p>
              </div>
            ) : (
              <Table>
                <TableHeader className="hidden md:table-header-group">
                  <TableRow>
                    <TableHead>Customer &amp; Site</TableHead>
                    <TableHead>Priority / Status</TableHead>
                    <TableHead>Technicians</TableHead>
                    <TableHead>Part &amp; Field Note</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="block divide-y divide-[#E8EFFA] md:table-row-group">
                  {displayRows.map((row, idx) => (
                    <TableRow
                      key={`${row.id}-${idx}`}
                      className="block p-4 md:table-row md:p-0"
                    >
                      <TableCell className="block px-0 py-1 md:table-cell md:max-w-[260px] md:px-4 md:py-3.5">
                        <span className="font-mono text-xs text-[#64748B]">
                          {shortJobRef(row.id)}
                        </span>
                        <div className="overflow-wrap-anywhere mt-0.5 font-semibold text-[#0B1D3A]">
                          {row.customerName}
                        </div>
                        <div className="overflow-wrap-anywhere text-xs text-[#64748B]">
                          {row.siteAddress}
                        </div>
                      </TableCell>
                      <TableCell className="block px-0 py-1.5 md:table-cell md:px-4 md:py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <PriorityBadge priority={row.priority} />
                          <StatusBadge status={row.status} />
                        </div>
                        <p className="tabular-nums mt-1 font-mono text-xs text-[#64748B]">
                          {row.durationMinutes} min
                        </p>
                      </TableCell>
                      <TableCell className="block px-0 py-1.5 md:table-cell md:max-w-[220px] md:px-4 md:py-3.5">
                        {row.technicians.length === 0 ? (
                          <span className="text-xs text-[#64748B]">
                            Unassigned
                          </span>
                        ) : (
                          <div className="space-y-2">
                            {row.technicians.map((tech) => (
                              <div
                                key={tech.id}
                                className="flex min-w-0 items-center gap-2"
                              >
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#DCE6F5] bg-[#EFF6FF] text-[11px] font-bold text-[#1D4ED8]">
                                  {getUserInitials(tech.name)}
                                </span>
                                <div className="min-w-0">
                                  <p className="overflow-wrap-anywhere text-xs font-semibold text-[#0B1D3A]">
                                    {tech.name}
                                  </p>
                                  <p className="overflow-wrap-anywhere text-[11px] text-[#64748B]">
                                    {tech.email}
                                  </p>
                                </div>
                              </div>
                            ))}
                            <Progress value={Math.min(100, (row.durationMinutes / 1440) * 100)} />
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="block px-0 py-1.5 md:table-cell md:max-w-[260px] md:px-4 md:py-3.5">
                        <div className="overflow-wrap-anywhere font-mono text-xs font-semibold text-[#0B1D3A]">
                          {row.partName} ({row.partQuantity})
                        </div>
                        {row.note ? (
                          <p className="overflow-wrap-anywhere mt-1 line-clamp-3 text-xs text-[#475569]">
                            {row.note}
                          </p>
                        ) : (
                          <p className="mt-1 inline-flex items-center gap-1 text-xs text-[#94A3B8]">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            <span>No field note</span>
                          </p>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
