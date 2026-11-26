import { useMemo, useState } from 'react';
import { useMessages, useTeamMembersQuery, useUsersQuery } from '@/components/hooks';
import { SearchableSelect, type SearchableSelectTriggerProps } from './SearchableSelect';

export function UserSelect({
  teamId,
  value,
  ...props
}: {
  teamId?: string;
  value?: string | null;
} & SearchableSelectTriggerProps) {
  const { t, labels } = useMessages();
  const { data: users, isLoading: usersLoading } = useUsersQuery();
  const { data: teamMembers, isLoading: teamMembersLoading } = useTeamMembersQuery(teamId);
  const [search, setSearch] = useState('');

  const listItems = useMemo(() => {
    if (!users) {
      return [];
    }
    if (!teamId || !teamMembers) {
      return users.data;
    }
    const teamMemberIds = teamMembers.data.map(({ userId }) => userId);
    return users.data.filter(({ id }) => !teamMemberIds.includes(id));
  }, [users, teamMembers, teamId]);

  const selected = listItems.find(item => item.id === value);
  const query = search.trim().toLowerCase();

  return (
    <SearchableSelect
      aria-label={t(labels.user)}
      {...props}
      value={value ?? null}
      isLoading={usersLoading || (!!teamId && teamMembersLoading)}
      search={search}
      onSearch={setSearch}
      renderValue={() => selected?.username ?? props.placeholder ?? t(labels.user)}
      options={listItems
        .filter(item => item.username.toLowerCase().includes(query))
        .map(({ id, username }) => ({ id, label: username }))}
    />
  );
}
