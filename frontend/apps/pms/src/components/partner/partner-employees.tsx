import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { DataTable, EnumTag, SectionTitle, type DataTableColumnDef } from '@sorark/raku/pro'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { useEmployeeLabels } from '@/components/employee/use-employee-labels'
import { employeeHooks } from '@/services/employees'
import type { Employee } from '@/types/employee'
import type { Partner } from '@/types/partner'

const EMPTY: Employee[] = []

/** この取引先を所属会社とする社員（BP・個人事業主）。社員の参照権限がある人だけに表示する */
export function PartnerEmployees({ partner }: { partner: Partner }) {
  const { t } = useTranslation()
  const { f, typeMap, statusMap } = useEmployeeLabels()
  const { data, isFetching } = employeeHooks.useList({
    partnerId: partner.id,
    pageSize: 100,
    sort: 'code.asc',
  })

  const columns: DataTableColumnDef<Employee>[] = [
    {
      accessorKey: 'code',
      header: f.code,
      meta: { title: f.code, mobile: 'hidden' },
    },
    {
      accessorKey: 'name',
      header: f.name,
      meta: { title: f.name, mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/employees/$id"
          params={{ id: row.original.id }}
          className="text-primary hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      accessorKey: 'type',
      header: f.type,
      meta: { title: f.type },
      cell: ({ row }) => <EnumTag value={row.original.type} map={typeMap} />,
    },
    {
      accessorKey: 'status',
      header: f.status,
      meta: { title: f.status },
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
    },
    {
      accessorKey: 'hireDate',
      header: f.hireDate,
      meta: { title: f.hireDate },
    },
  ]

  return (
    <Card className="gap-4" data-testid="partner-employees">
      <CardHeader className="space-y-1.5">
        <SectionTitle as="h2" className="text-base">
          {t('partner.employees.title')}
        </SectionTitle>
        <CardDescription>{t('partner.employees.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={columns}
          data={data?.list ?? EMPTY}
          loading={isFetching}
          emptyText={t('partner.employees.empty')}
        />
      </CardContent>
    </Card>
  )
}
