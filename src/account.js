export const legalLinks = '<div class="legal-links"><a href="/termos/">Termos de Uso</a> <a href="/privacidade/">Privacidade</a> · <a href="/ajuda/">Ajuda</a></div>'

const pages = {
  '/termos/': ['Termos de Uso', `
    <p>O Concur é um espaço gratuito para organizar estudos para concursos. Use uma conta própria e cadastre apenas materiais que você tem autorização para usar.</p>
    <h2>Biblioteca</h2><p>Seu espaço é privado. A biblioteca vinculada a duas contas autorizadas é compartilhada entre elas. As permissões de arquivos no Drive continuam a cargo de quem os administra.</p>
    <h2>Conteúdo de estudo</h2><p>Questões e resumos são apoio ao estudo. Confira o edital, a lei e as fontes oficiais ao se preparar para a prova.</p>
    <h2>Sua conta</h2><p>Em Configurações, você pode corrigir o perfil, exportar seus dados e solicitar a exclusão da conta.</p>`],
  '/privacidade/': ['Política de Privacidade', `
    <h2>Dados usados pelo Concur</h2><p>A operação do Concur usa seu nome e e-mail para manter a conta, e seus materiais, agenda e progresso para fornecer o espaço de estudo. Os dados podem incluir registros técnicos de segurança e disponibilidade.</p>
    <h2>Serviços envolvidos</h2><p>Supabase hospeda autenticação, dados e armazenamento. Netlify hospeda a interface. Um preview do Google Drive se comunica com o Google quando aberto, sujeito às permissões do arquivo e à sessão Google. Esses serviços podem processar dados fora do Brasil.</p>
    <h2>Retenção e direitos</h2><p>Os dados do espaço ficam associados à sua conta durante o uso. Registros técnicos e backups podem ter retenção própria. A LGPD (Lei 13.709/2018, art. 18) prevê acesso, correção, portabilidade e exclusão, além dos demais direitos aplicáveis.</p>
    <h2>Como exercer seus direitos</h2><p>Em Configurações, exporte seus dados, corrija seu perfil ou exclua a conta. Para recuperar acesso, use a <a href="/exclusao/">página de exclusão e recuperação</a>.</p>`],
  '/ajuda/': ['Ajuda', `
    <h2>Entrar no Concur</h2><p>Se o cadastro estiver pendente, use “Reenviar confirmação” na tela de acesso. Para abrir um material restrito do Drive, entre no Google com a conta que tem acesso ao arquivo.</p>
    <h2>Acesso e exclusão</h2><p>Use a <a href="/exclusao/">página de exclusão e recuperação</a> se não tiver mais a senha. Dentro do app, gerencie seus dados em Configurações.</p>
    <p>Consulte a <a href="/status/">página de status</a> para verificar a conexão com a configuração do Concur.</p>`],
  '/status/': ['Status do Concur', '<p id="service-status" role="status">Verificando o serviço…</p>'],
  '/exclusao/': ['Acesso e exclusão da conta', `
    <p>Com acesso à conta, a exclusão fica em Configurações. Se esqueceu a senha, solicite um link de recuperação.</p>
    <form data-action="recover"><label>E-mail<input name="email" type="email" required autocomplete="email"></label><button>Enviar link</button></form>`],
}

export function publicPage(pathname, brand, status) {
  const page = pages[pathname.replace(/\/?$/, '/')]
  return page ? `<div class="public-wrap"><header>${brand}</header><article class="panel public-page"><h1>${page[0]}</h1>
    ${status}${page[1]}${legalLinks}</article></div>` : ''
}

export function settings(profile, escape, preferences) {
  return `<div class="columns">
    <section class="panel"><h2>Perfil</h2><form data-action="profile-save"><label>Nome<input name="name" required maxlength="100" value="${escape(profile?.name)}"></label><button>Salvar perfil</button></form></section>
    <section class="panel"><h2>Senha</h2><form data-action="password-change"><label>Nova senha<input name="password" type="password" minlength="8" autocomplete="new-password" required></label><button>Trocar senha</button></form></section>
    <section class="panel"><h2>Hábitos</h2>
      <form data-action="study-preferences"><label>Meta semanal (min)<input name="weekly" type="number" min="0" max="10080" value="${preferences.weekly}"></label>
      <label class="check-field"><input name="reminder" type="checkbox" ${preferences.reminder ? 'checked' : ''}> Lembrete de revisão neste dispositivo</label><button>Salvar preferências</button></form>
    </section>
    <section class="panel"><h2>Seus dados</h2><button data-action="export-data">Exportar dados</button>${legalLinks}</section>
    <section class="panel"><h2>Excluir minha conta</h2><details><summary>Revisar exclusão</summary>
      <p>Essa ação apaga sua conta e seu progresso do Concur.</p>
      <form data-action="account-delete">
        <label>Senha atual<input name="password" type="password" autocomplete="current-password" required></label>
        <label>Digite EXCLUIR<input name="confirm" pattern="EXCLUIR" required></label>
        <button>Excluir minha conta</button>
      </form></details></section>
  </div>`
}

export async function exportOwnData(client, session) {
  const id = session.user.id
  const tables = [
    'materials', 'user_contests', 'agenda_items', 'agenda_progress', 'study_sessions', 'tasks', 'study_bookmarks',
    'ai_questions', 'question_attempts', 'simulados', 'simulado_answers', 'error_notebook', 'review_queue',
    'flashcards', 'notes', 'topic_progress', 'cycles', 'calendar_events', 'habits',
  ]
  const datasets = await Promise.all([
    ...tables.map(async table => [table, await pageExport(client, table, 'user_id', id)]),
    pageExport(client, 'contests', 'owner_id', id).then(rows => ['contests', rows]),
    pageExport(client, 'profiles', 'id', id).then(rows => ['profile', rows]),
  ])
  const blob = new Blob([JSON.stringify({ email: session.user.email, exportedAt: new Date().toISOString(), ...Object.fromEntries(datasets) }, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'concur-meus-dados.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

async function pageExport(client, table, owner, id) {
  const rows = []
  const order = { agenda_progress: 'agenda_id', study_bookmarks: 'material_id', topic_progress: 'topic_id' }[table] ?? 'id'
  for (let offset = 0; ; offset += 500) {
    const result = await client.from(table).select('*').eq(owner, id).order(order).range(offset, offset + 499)
    if (result.error) throw new Error('Não foi possível exportar seus dados. Tente novamente.')
    rows.push(...result.data)
    if (result.data.length < 500) return rows
  }
}
