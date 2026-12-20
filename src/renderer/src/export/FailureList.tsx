// export problems grouped by message, with a few of the affected file names

// how many file names a group lists before "and N more"
const MAX_NAMES = 3

export function FailureList(props: { title: string; groups: { error: string; names: string[] }[]; muted?: boolean }) {
  return (
    <div className={props.muted ? 'failures muted' : 'failures'}>
      <h3>{props.title}</h3>
      <ul>
        {props.groups.map((group) => (
          <li key={group.error}>
            <span className="failure-error">{group.error}</span>
            <span className="failure-names">
              {group.names.slice(0, MAX_NAMES).join(', ')}
              {group.names.length > MAX_NAMES && ` and ${group.names.length - MAX_NAMES} more`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
