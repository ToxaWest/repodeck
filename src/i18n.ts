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
  viewLog: 'Log', viewCommit: 'Commit', view: 'View', textOrHash: 'Text or hash', user: 'Author', branchFilter: 'Branch', allBranches: 'All branches', currentBranch: 'HEAD (current branch)',
  noCommits: 'No commits', pickCommit: 'Choose a commit', copyHash: 'Copy the hash', copied: 'copied', inBranches: 'In branches ({0}): {1}', checkoutHint: 'Double-click to check out', refreshLog: 'Refresh',
  pullOther: 'Pull from another branch…', pullInto: 'Pull into {0}', findRemoteBranch: 'Find a branch', updateBranches: 'Update the list', pulledFrom: 'pulled {0}',
  modeMerge: 'Merge', modeRebase: 'Rebase', modeFf: 'Fast-forward only', noBranches: 'No branches. Update the list.',
  abortOp: 'Abort {0}', abortTitle: 'Abort the {0}?', abortBody: 'The project returns to its state before it started. Conflicts you have already resolved will be lost.', aborted: 'cancelled',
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
  showProjects: 'Show the projects ({0}1)', hideProjects: 'Hide the projects ({0}1)',
  uncommittedRow: 'Not committed: {0}',
  localOnly: 'local', commitsTab: 'Commits',
  history: 'History', showHistory: 'File history', showBlame: 'Blame: who wrote each line', copyPath: 'Copy the path', withCurrent: 'Compare with the current file', restoreVersion: 'Restore this version…', currentFile: 'current file',
  restoreTitle: 'Restore {0} from {1}?', restoreBody: 'The working file is replaced with this version. Changes in it that are not committed will be lost. Nothing is committed.', restoreAction: 'Restore', restored: 'version restored',
  renamedFrom: 'renamed from {0}', noHistory: 'This file has not been committed yet', upTo: 'up to {0}', showInLog: 'Show in Log', back: 'Back', notCommitted: 'Not committed yet',
  blameBefore: 'Blame before this commit', blameBeforeHint: 'Shows the file as it was before this commit, to find who wrote the line earlier', blameLeft: 'Blame in the left column',
  editable: 'editable', readOnly: 'read-only', prevChange: 'Previous change', nextChange: 'Next change',
  takeChange: 'Take this change', dropChange: 'Drop this change', changeOf: 'Change {0} of {1}', nextConflict: 'Next conflict', undo: 'Undo', revertChange: 'Revert this change', revertLines: 'Revert the change or the selected lines',
  noMarkers: 'The file has no conflict marks any more. It may have been resolved outside.', useFile: 'Use the file as it is',
  conflictsLeft: 'Conflicts left: {0}', conflictsDone: 'No conflicts left. Check the result and apply it.', applyMerge: 'Apply', takeLeft: 'Take left', takeRight: 'Take right', takeBoth: 'Take both', mergeResult: 'Result',
  sideMine: 'Mine ({0})', sideIncoming: 'Incoming', sideBase: 'The branch below', sideMyCommit: 'My commit', conflictIn: 'Conflict in {0}', deletedBy: 'Deleted in: {0}',
  binaryConflict: 'This file cannot be merged as text. Choose one side.', resolveConflict: 'Resolve…', takeWhole: 'Take the whole file: {0}', resolvedFile: 'conflict resolved',
  stash: 'Stash', stashAll: 'Stash all', stashMessage: 'What is being put aside (optional)', stashPop: 'Restore', stashDrop: 'Delete', noStashes: 'Nothing is stashed', stashed: 'changes stashed', stashRestored: 'changes restored', stashDropped: 'stash deleted',
  dropStashTitle: 'Delete this stash?', dropStashBody: 'The stashed changes will be lost: {0}',
  continueOp: 'Continue {0}', done: 'done', forcePush: 'Force push…', forcePushTitle: 'Force push to {0}?', forcePushBody: 'Your commits replace the ones on the server. Remote commits that will disappear from the branch: {0}. If someone has pushed anything you have not seen, the push is refused.',
  checkout: 'Check out', mergeInto: 'Merge into {0}', rebaseOnto: 'Rebase {0} onto this branch', updateBranch: 'Update from the server', rename: 'Rename…', deleteBranch: 'Delete', newName: 'New name', branchDeleted: 'branch deleted',
  unmergedTitle: 'Delete {0} with its commits?', unmergedBody: 'It has commits that are on no other remote branch. Without it they will be hard to find.',
  branchHere: 'New branch from here…', branchName: 'Branch name', cherryPick: 'Cherry-pick into {0}', revertCommit: 'Revert this commit', resetSoft: 'Undo later commits, keep their changes', resetHard: 'Move {0} here, drop later commits…',
  resetTitle: 'Drop the commits after {0}?', resetBody: 'The branch moves to this commit. The later commits disappear from it. Uncommitted work is kept, or Git refuses to do this.', actionsHint: 'Right-click for actions',
  // Errors and notes from the backend.
  e_conflict: 'There are conflicts. Open the red files and resolve them, or abort at the top.', e_unresolved: 'Some conflicts are not resolved yet', e_use_continue: 'Resolve the conflicts and press Continue at the top',
  e_unmerged_branch: 'The branch has commits that are nowhere else', e_no_upstream: 'The branch is not linked to a remote one', e_stash_conflict: 'The stash conflicts with the current files. Resolve the red files. The stash itself is kept.',
  e_not_editable: 'This file cannot be edited here', e_changed_on_disk: 'The file was changed by another program, so your last edit was not saved. The current version is shown.',
  e_timeout: 'The command did not respond within {0} s', e_no_webstorm: 'WebStorm was not found. Turn on shell scripts in JetBrains Toolbox.',
  e_open: 'Could not open the folder', e_git: 'git failed without a message', e_hash: 'Invalid commit hash', e_large: 'The file is too large to show',
  e_binary: 'Binary file', e_no_message: 'Write a commit message', e_no_files: 'No files selected', e_stale: 'The list of changes is out of date. Refresh and try again.',
  e_amend_pushed: 'The last commit is already pushed, so changing it is not safe', e_markers: '{0} still has conflict markers',
  e_amend_operation: 'Amend is not available until the current operation is finished', e_all_files: 'During a merge or rebase all files have to be committed together',
  e_revert_conflict: 'Files with conflicts cannot be reverted. Resolve the conflict first.', e_trash: 'Could not move to the trash: {0}',
  e_no_remote: 'The repository has no remote', e_detached: 'HEAD is not on a branch, there is nothing to push',
  e_operation: 'Finish the current merge or rebase first',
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
  viewLog: 'Log', viewCommit: 'Commit', view: 'Вигляд', textOrHash: 'Текст або хеш', user: 'Автор', branchFilter: 'Гілка', allBranches: 'Усі гілки', currentBranch: 'HEAD (поточна гілка)',
  noCommits: 'Комітів немає', pickCommit: 'Вибери коміт', copyHash: 'Скопіювати хеш', copied: 'скопійовано', inBranches: 'У гілках ({0}): {1}', checkoutHint: 'Подвійний клік перемикає на гілку', refreshLog: 'Оновити',
  pullOther: 'Pull з іншої гілки…', pullInto: 'Pull у {0}', findRemoteBranch: 'Знайти гілку', updateBranches: 'Оновити список', pulledFrom: 'підтягнуто {0}',
  modeMerge: 'Merge', modeRebase: 'Rebase', modeFf: 'Лише fast-forward', noBranches: 'Гілок немає. Онови список.',
  abortOp: 'Скасувати {0}', abortTitle: 'Скасувати {0}?', abortBody: 'Проєкт повернеться до стану перед початком. Уже розв’язані конфлікти пропадуть.', aborted: 'скасовано',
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
  showProjects: 'Показати проєкти ({0}1)', hideProjects: 'Згорнути проєкти ({0}1)',
  uncommittedRow: 'Не закомічено: {0}',
  localOnly: 'локальний', commitsTab: 'Коміти',
  history: 'Історія', showHistory: 'Історія файлу', showBlame: 'Blame: хто написав кожен рядок', copyPath: 'Скопіювати шлях', withCurrent: 'Порівнювати з поточним файлом', restoreVersion: 'Повернути цю версію…', currentFile: 'поточний файл',
  restoreTitle: 'Повернути {0} до {1}?', restoreBody: 'Файл у проєкті заміниться цією версією. Незакомічені зміни в ньому пропадуть. Нічого не комітиться.', restoreAction: 'Повернути', restored: 'версію повернуто',
  renamedFrom: 'раніше {0}', noHistory: 'Цей файл ще не комітили', upTo: 'до {0}', showInLog: 'Показати в Log', back: 'Назад', notCommitted: 'Ще не закомічено',
  blameBefore: 'Blame до цього коміту', blameBeforeHint: 'Показує файл, яким він був до цього коміту, щоб знайти, хто написав рядок раніше', blameLeft: 'Blame у лівій колонці',
  editable: 'можна редагувати', readOnly: 'лише перегляд', prevChange: 'Попередня зміна', nextChange: 'Наступна зміна',
  takeChange: 'Взяти цю зміну', dropChange: 'Відкинути цю зміну', changeOf: 'Зміна {0} із {1}', nextConflict: 'Наступний конфлікт', undo: 'Скасувати дію', revertChange: 'Відкотити цю зміну', revertLines: 'Відкотити зміну або виділені рядки',
  noMarkers: 'У файлі вже немає позначок конфлікту. Можливо, його розв’язали поза застосунком.', useFile: 'Взяти файл як є',
  conflictsLeft: 'Залишилось конфліктів: {0}', conflictsDone: 'Конфліктів більше немає. Переглянь результат і застосуй.', applyMerge: 'Застосувати', takeLeft: 'Взяти ліве', takeRight: 'Взяти праве', takeBoth: 'Взяти обидва', mergeResult: 'Результат',
  sideMine: 'Моє ({0})', sideIncoming: 'Те, що приходить', sideBase: 'Гілка, на яку переносиш', sideMyCommit: 'Мій коміт', conflictIn: 'Конфлікт у {0}', deletedBy: 'Видалено тут: {0}',
  binaryConflict: 'Цей файл не можна злити як текст. Вибери одну сторону.', resolveConflict: 'Розв’язати…', takeWhole: 'Взяти весь файл: {0}', resolvedFile: 'конфлікт розв’язано',
  stash: 'Stash', stashAll: 'Сховати все', stashMessage: 'Що відкладаєш (необов’язково)', stashPop: 'Повернути', stashDrop: 'Видалити', noStashes: 'Нічого не сховано', stashed: 'зміни сховано', stashRestored: 'зміни повернуто', stashDropped: 'stash видалено',
  dropStashTitle: 'Видалити цей stash?', dropStashBody: 'Сховані зміни пропадуть: {0}',
  continueOp: 'Продовжити {0}', done: 'готово', forcePush: 'Force push…', forcePushTitle: 'Force push у {0}?', forcePushBody: 'Твої коміти замінять ті, що на сервері. Зникне з гілки серверних комітів: {0}. Якщо хтось запушив те, чого ти ще не бачиш, push буде відхилено.',
  checkout: 'Перейти на гілку', mergeInto: 'Влити в {0} (merge)', rebaseOnto: 'Перенести {0} на цю гілку (rebase)', updateBranch: 'Оновити із сервера', rename: 'Перейменувати…', deleteBranch: 'Видалити', newName: 'Нова назва', branchDeleted: 'гілку видалено',
  unmergedTitle: 'Видалити {0} разом із комітами?', unmergedBody: 'У ній є коміти, яких немає в жодній гілці на сервері. Без неї їх буде важко знайти.',
  branchHere: 'Нова гілка звідси…', branchName: 'Назва гілки', cherryPick: 'Cherry-pick у {0}', revertCommit: 'Скасувати цей коміт (revert)', resetSoft: 'Скасувати пізніші коміти, зміни лишити', resetHard: 'Повернути {0} сюди, пізніші коміти прибрати…',
  resetTitle: 'Прибрати коміти після {0}?', resetBody: 'Гілка стане на цей коміт, а пізніші з неї зникнуть. Незакомічене збережеться, або Git відмовиться це робити.', actionsHint: 'Правий клік відкриває дії',
  e_conflict: 'Є конфлікти. Відкрий червоні файли і розв’яжи їх, або скасуй операцію вгорі.', e_unresolved: 'Ще не всі конфлікти розв’язано', e_use_continue: 'Розв’яжи конфлікти і натисни «Продовжити» вгорі',
  e_unmerged_branch: 'У гілці є коміти, яких більше ніде немає', e_no_upstream: 'Гілка не прив’язана до серверної', e_stash_conflict: 'Stash конфліктує з поточними файлами. Розв’яжи червоні файли. Сам stash збережено.',
  e_not_editable: 'Цей файл тут редагувати не можна', e_changed_on_disk: 'Файл змінила інша програма, тому остання правка не збереглася. Показано поточну версію.',
  e_timeout: 'Команда не відповіла за {0} с', e_no_webstorm: 'WebStorm не знайдено. Увімкни shell scripts у JetBrains Toolbox.',
  e_open: 'Не вдалося відкрити папку', e_git: 'git завершився з помилкою без пояснень', e_hash: 'Некоректний хеш коміту', e_large: 'Файл завеликий для перегляду',
  e_binary: 'Бінарний файл', e_no_message: 'Напиши повідомлення коміту', e_no_files: 'Не вибрано жодного файлу', e_stale: 'Список змін застарів, онови його і спробуй ще раз',
  e_amend_pushed: 'Останній коміт уже запушено, змінювати його небезпечно', e_markers: 'У файлі {0} ще є маркери конфлікту',
  e_amend_operation: 'Amend недоступний, поки не завершено поточну операцію', e_all_files: 'Під час merge чи rebase треба комітити всі файли разом',
  e_revert_conflict: 'Файли з конфліктом відкотити не можна, спершу розв’яжи конфлікт', e_trash: 'Не вдалося перемістити в кошик: {0}',
  e_no_remote: 'У репозиторію немає remote', e_detached: 'HEAD не на гілці, пушити нічого',
  e_operation: 'Спершу заверши поточний merge чи rebase',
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
