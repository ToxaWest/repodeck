const en = {
  projects: 'Projects', fetchAll: 'Fetch all projects', rescan: 'Rescan folders', settings: 'Settings', search: 'Search', searchProject: 'Find a project',
  attention: 'Need attention', all: 'All', error: 'error', uncommitted: 'Uncommitted: {0}', notPushed: 'Not pushed: {0}', canPull: 'To pull: {0}',
  otherUnpushed: 'also not pushed: {0}', noRepos: 'No Git projects in the chosen folders. Add others in Settings.', nothingFound: 'Nothing found',
  allClean: 'Everything is committed and pushed', scanning: 'Looking for projects…', pickProject: 'Choose a project on the left',
  welcome: 'Where are your projects?', welcomeText: 'RepoDeck finds every Git repository in these folders and shows what is not committed or not pushed.',
  chooseFolders: 'Choose folders…', scanHome: 'Search the whole home folder', projectFolders: 'Project folders',
  inProgress: '{0} in progress', openFolder: 'Open folder', diverged: 'The branches have diverged: your commits will be placed on top of the remote ones',
  pullRebase: 'Pull with rebase', pushTo: 'Push to {0}', noTarget: 'No remote, or HEAD is not on a branch',
  changes: 'Changes', unpushedTab: 'Not pushed', newFiles: 'New files', noChanges: 'No uncommitted changes', revertSelected: 'Revert selected',
  message: 'Commit message', branchPushed: 'Everything on this branch is pushed', twoColumns: 'Side by side', pickFile: 'Choose a file to see its changes',
  revertTitle: 'Revert {0}?', revertBody: 'Changes to files that are already in Git will be lost for good. New files go to the trash.',
  revert: 'Revert', revertFile: 'Revert {0}', reverting: 'Reverting…', reverted: 'changes reverted', cancel: 'Cancel', close: 'Close',
  pushed: 'pushed', committed: 'committed', fetched: 'fetch finished', pulled: 'updated', onBranch: 'on branch {0}',
  fetchFailed: 'Fetch failed: {0}', fetchDone: 'Fetch finished', includeFile: 'Include {0} in the commit',
  addFolder: 'Add folder…', remove: 'Remove {0}', saveScan: 'Save and scan', scanFolders: 'Folders to scan',
  scanFoldersHint: 'Projects are looked for only here, including subfolders.', excluded: 'Folders to skip',
  excludedHint: 'Hidden folders, node_modules, vendor and target are always skipped.', autoFetch: 'Fetch all projects every 15 minutes',
  autoFetchHint: 'Without a fetch the app does not know about new commits on the server.', language: 'Language', systemLanguage: 'System',
  findBranch: 'Find or create a branch', createBranch: 'Create branch “{0}”', local: 'Local', remote: 'Remote', current: 'current',
  projectSettings: 'Project settings', author: 'Author: {0}', noAuthor: 'No commit author set', authorTitle: 'Author and account',
  generalIdentity: 'General Git settings', otherIdentity: 'Another author', name: 'Name', email: 'Email', sshKey: 'SSH key', sshDefault: 'Default', chooseKey: 'Choose…',
  sshHint: 'The author is only a signature on commits. For SSH remotes, the key decides which account pushes. For HTTPS, put the account in the URL: https://user@github.com/…',
  customSsh: 'This project has its own core.sshCommand. It is kept unless you choose a key here.', saveAuthor: 'Save author', authorSaved: 'author saved',
  remotes: 'Remotes', noRemotes: 'No remotes yet, so there is nowhere to push.', addRemote: 'Add remote', save: 'Save', add: 'Add', removeShort: 'Remove',
  removeRemoteTitle: 'Remove {0}?', removeRemoteBody: 'The project forgets this address and its remote branches. Nothing is deleted on the server.', remoteSaved: 'remote saved', remoteRemoved: 'remote removed',
  savedAuthors: 'Saved authors', savedAuthorsHint: 'They appear here after you set an author in a project.',
  createRepo: 'Create a repository in a folder', create: 'Create repository', withGitignore: 'Add a .gitignore (node_modules, dist, .env and so on)',
  gitignoreExists: 'The folder already has a .gitignore.', remoteOptional: 'Remote address (optional)', repoCreated: 'repository created',
  insideRepo: 'This folder is already inside the repository {0}. A new one will be nested in it.', moreFiles: 'and {0} more. Add them to .gitignore if they do not belong in Git.',
  e_already_repo: 'This folder already has a repository', e_remote_name: 'Invalid remote name', e_remote_url: 'Enter the remote address', e_ssh_key: 'The SSH key file was not found',
  file_one: '{0} file', file_other: '{0} files', commit_one: '{0} commit', commit_other: '{0} commits',
  // Errors and notes from the backend.
  e_timeout: 'The command did not respond within {0} s', e_no_webstorm: 'WebStorm was not found. Turn on shell scripts in JetBrains Toolbox.',
  e_open: 'Could not open the folder', e_git: 'git failed without a message', e_hash: 'Invalid commit hash', e_large: 'The file is too large to show',
  e_binary: 'Binary file', e_no_message: 'Write a commit message', e_no_files: 'No files selected', e_stale: 'The list of changes is out of date. Refresh and try again.',
  e_amend_pushed: 'The last commit is already pushed, so changing it is not safe', e_markers: '{0} still has conflict markers',
  e_amend_operation: 'Amend is not available until the current operation is finished', e_all_files: 'During a merge or rebase all files have to be committed together',
  e_revert_conflict: 'Files with conflicts cannot be reverted. Resolve the conflict first.', e_trash: 'Could not move to the trash: {0}',
  e_no_remote: 'The repository has no remote', e_detached: 'HEAD is not on a branch, there is nothing to push',
  e_operation: 'Finish the current merge or rebase first', e_rebase_conflict: 'There are conflicts, so the rebase was cancelled and everything is as it was. Do it in WebStorm.',
  e_branch_name: 'Invalid branch name', e_home: 'HOME is not set',
}
type Key = keyof typeof en
type Dict = Record<Exclude<Key, 'file_other' | 'commit_other'> | 'file_few' | 'file_many' | 'commit_few' | 'commit_many', string>

const uk: Dict = {
  projects: 'Проєкти', fetchAll: 'Fetch усіх проєктів', rescan: 'Пересканувати папки', settings: 'Налаштування', search: 'Пошук', searchProject: 'Пошук проєкту',
  attention: 'Потребують уваги', all: 'Усі', error: 'помилка', uncommitted: 'Незакомічено: {0}', notPushed: 'Не запушено: {0}', canPull: 'Можна забрати: {0}',
  otherUnpushed: 'не запушено ще: {0}', noRepos: 'У вибраних папках немає Git-проєктів. Додай інші в налаштуваннях.', nothingFound: 'Нічого не знайдено',
  allClean: 'Усе закомічено і запушено', scanning: 'Шукаю проєкти…', pickProject: 'Вибери проєкт ліворуч',
  welcome: 'Де лежать твої проєкти?', welcomeText: 'RepoDeck знайде в цих папках усі Git-репозиторії і покаже, де є незакомічене чи незапушене.',
  chooseFolders: 'Вибрати папки…', scanHome: 'Шукати в усій домашній папці', projectFolders: 'Папки з проєктами',
  inProgress: 'Триває {0}', openFolder: 'Відкрити папку', diverged: 'Гілки розійшлися: твої коміти стануть поверх серверних',
  pullRebase: 'Pull з rebase', pushTo: 'Push у {0}', noTarget: 'Немає remote або HEAD не на гілці',
  changes: 'Зміни', unpushedTab: 'Не запушено', newFiles: 'Нові файли', noChanges: 'Незакомічених змін немає', revertSelected: 'Відкотити вибране',
  message: 'Повідомлення коміту', branchPushed: 'На цій гілці все запушено', twoColumns: 'Дві колонки', pickFile: 'Вибери файл, щоб побачити зміни',
  revertTitle: 'Відкотити {0}?', revertBody: 'Зміни у файлах, які вже є в Git, зникнуть назавжди. Нові файли потраплять у кошик.',
  revert: 'Відкотити', revertFile: 'Відкотити {0}', reverting: 'Відкочую…', reverted: 'зміни відкочено', cancel: 'Скасувати', close: 'Закрити',
  pushed: 'запушено', committed: 'закомічено', fetched: 'fetch завершено', pulled: 'оновлено', onBranch: 'гілка {0}',
  fetchFailed: 'Fetch не вдався: {0}', fetchDone: 'Fetch завершено', includeFile: 'Додати {0} до коміту',
  addFolder: 'Додати папку…', remove: 'Прибрати {0}', saveScan: 'Зберегти і сканувати', scanFolders: 'Папки для сканування',
  scanFoldersHint: 'Проєкти шукаються лише тут, разом із вкладеними папками.', excluded: 'Не заходити в папки',
  excludedHint: 'Приховані папки, node_modules, vendor і target пропускаються завжди.', autoFetch: 'Робити fetch усіх проєктів кожні 15 хвилин',
  autoFetchHint: 'Без fetch програма не знає про нові коміти на сервері.', language: 'Мова', systemLanguage: 'Як у системі',
  findBranch: 'Знайти або створити гілку', createBranch: 'Створити гілку «{0}»', local: 'Локальні', remote: 'На сервері', current: 'поточна',
  projectSettings: 'Налаштування проєкту', author: 'Автор: {0}', noAuthor: 'Автора комітів не задано', authorTitle: 'Автор і акаунт',
  generalIdentity: 'Загальні налаштування Git', otherIdentity: 'Інший автор', name: 'Ім’я', email: 'Email', sshKey: 'SSH-ключ', sshDefault: 'Типовий', chooseKey: 'Вибрати…',
  sshHint: 'Автор це лише підпис у комітах. Для SSH-адрес акаунт, яким пушиш, визначає ключ. Для HTTPS додай акаунт в адресу: https://user@github.com/…',
  customSsh: 'У проєкту є власний core.sshCommand. Він лишиться, якщо не вибрати ключ тут.', saveAuthor: 'Зберегти автора', authorSaved: 'автора збережено',
  remotes: 'Remote-адреси', noRemotes: 'Remote ще немає, тому пушити нікуди.', addRemote: 'Додати remote', save: 'Зберегти', add: 'Додати', removeShort: 'Прибрати',
  removeRemoteTitle: 'Прибрати {0}?', removeRemoteBody: 'Проєкт забуде цю адресу і її віддалені гілки. На сервері нічого не видалиться.', remoteSaved: 'remote збережено', remoteRemoved: 'remote прибрано',
  savedAuthors: 'Збережені автори', savedAuthorsHint: 'З’являються тут, коли задаєш автора в проєкті.',
  createRepo: 'Створити репозиторій у папці', create: 'Створити репозиторій', withGitignore: 'Додати .gitignore (node_modules, dist, .env тощо)',
  gitignoreExists: 'У папці вже є .gitignore.', remoteOptional: 'Remote-адреса (необов’язково)', repoCreated: 'репозиторій створено',
  insideRepo: 'Ця папка вже всередині репозиторію {0}. Новий буде вкладеним у нього.', moreFiles: 'і ще {0}. Додай їх у .gitignore, якщо їм не місце в Git.',
  e_already_repo: 'У цій папці вже є репозиторій', e_remote_name: 'Некоректна назва remote', e_remote_url: 'Вкажи адресу remote', e_ssh_key: 'Файл SSH-ключа не знайдено',
  file_one: '{0} файл', file_few: '{0} файли', file_many: '{0} файлів', commit_one: '{0} коміт', commit_few: '{0} коміти', commit_many: '{0} комітів',
  e_timeout: 'Команда не відповіла за {0} с', e_no_webstorm: 'WebStorm не знайдено. Увімкни shell scripts у JetBrains Toolbox.',
  e_open: 'Не вдалося відкрити папку', e_git: 'git завершився з помилкою без пояснень', e_hash: 'Некоректний хеш коміту', e_large: 'Файл завеликий для перегляду',
  e_binary: 'Бінарний файл', e_no_message: 'Напиши повідомлення коміту', e_no_files: 'Не вибрано жодного файлу', e_stale: 'Список змін застарів, онови його і спробуй ще раз',
  e_amend_pushed: 'Останній коміт уже запушено, змінювати його небезпечно', e_markers: 'У файлі {0} ще є маркери конфлікту',
  e_amend_operation: 'Amend недоступний, поки не завершено поточну операцію', e_all_files: 'Під час merge чи rebase треба комітити всі файли разом',
  e_revert_conflict: 'Файли з конфліктом відкотити не можна, спершу розв’яжи конфлікт', e_trash: 'Не вдалося перемістити в кошик: {0}',
  e_no_remote: 'У репозиторію немає remote', e_detached: 'HEAD не на гілці, пушити нічого',
  e_operation: 'Спершу заверши поточний merge чи rebase', e_rebase_conflict: 'Є конфлікти, тому rebase скасовано і все повернуто як було. Зроби його у WebStorm.',
  e_branch_name: 'Некоректна назва гілки', e_home: 'HOME не задано',
}

export type Lang = 'auto' | 'en' | 'uk'
let lang: 'en' | 'uk' = 'en'

/** Called by App while rendering, so everything below it renders in the chosen language. */
export function setLang(l: Lang) {
  lang = l === 'auto' ? (navigator.language.toLowerCase().startsWith('uk') ? 'uk' : 'en') : l
  document.documentElement.lang = lang
}
export const locale = () => (lang === 'uk' ? 'uk-UA' : undefined)

const lookup = (key: string) => (({ en, uk })[lang] as Record<string, string>)[key]
const fill = (s: string, args: (string | number)[]) => s.replace(/\{(\d)\}/g, (_, i) => String(args[i] ?? ''))

export const t = (key: Exclude<Key, `${string}_one` | `${string}_other`>, ...args: (string | number)[]) => fill(lookup(key), args)
export const count = (noun: 'file' | 'commit', n: number) =>
  fill(lookup(`${noun}_${new Intl.PluralRules(lang).select(n)}`), [n])

/** The backend sends its own errors as "@code" or "@code:argument". Git's output stays as is. */
export function errorText(e: unknown) {
  const s = String(e)
  const m = /^@(\w+)(?::([\s\S]*))?$/.exec(s)
  const text = m && lookup(`e_${m[1]}`)
  return text ? fill(text, [m[2] ?? '']) : s
}
