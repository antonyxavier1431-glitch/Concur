insert into public.contests(id,title,role,organizer,area,exam_at,duration_minutes,minimum_points,essay_minimum,details)
values ('c0c0c0c0-2026-1220-0000-000000000001','Câmara Municipal de Cuiabá','Técnico Legislativo','Instituto Selecon','Legislativo',null,270,40,40,'{"objective_questions":70,"objective_points":100,"essay_lines_min":20,"essay_lines_max":30,"essay_points":100,"session":"tarde","exam_date":"2026-12-20","no_new_subject_after":"2026-12-17"}')
on conflict (id) do nothing;
insert into public.contest_subjects(contest_id,name,area,question_count,point_weight,material_gap) values
('c0c0c0c0-2026-1220-0000-000000000001','Língua Portuguesa','Básicos',null,1,false),
('c0c0c0c0-2026-1220-0000-000000000001','Raciocínio Lógico e Matemático','Básicos',null,1,false),
('c0c0c0c0-2026-1220-0000-000000000001','História de Mato Grosso','Gerais',null,1,false),
('c0c0c0c0-2026-1220-0000-000000000001','Informática','Gerais',null,1,false),
('c0c0c0c0-2026-1220-0000-000000000001','Ética e Filosofia','Gerais',null,1,false),
('c0c0c0c0-2026-1220-0000-000000000001','Segurança do Trabalho','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Arquivologia','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Orçamento Público','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Lei Orgânica','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Estatuto dos Servidores','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Contabilidade Pública','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Atendimento ao Público','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Redação Oficial','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Direito Constitucional','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Controle da Administração Pública','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Administração Pública e Direito Administrativo','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Relações Interpessoais','Específicos',null,1.75,false),
('c0c0c0c0-2026-1220-0000-000000000001','Regimento Interno e Processo Legislativo','Específicos',null,1.75,true)
on conflict(contest_id,name) do nothing;
insert into public.achievements(id,title,description,threshold) values
('first_session','Primeiro estudo','Registre uma sessão de estudo',1),
('seven_days','Sete dias','Estude em sete dias diferentes',7),
('hundred_questions','Cem questões','Resolva cem questões',100)
on conflict(id) do nothing;
insert into public.agenda_templates(contest_id,day,title,details) values
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-07','Arquivologia',''),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-08','Redação Oficial e Português',''),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-09','Direito Administrativo e Lei Orgânica','Cartão de confirmação às 17h'),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-10','Processo Legislativo, Regimento, Informática e LGPD',''),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-11','Revisão de Arquivologia, Contabilidade, Segurança do Trabalho e discursiva',''),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-12','Simulado parcial de Específicos',''),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-13','História e Geografia de MT, Ética, Relações e Lógica',''),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-14','Direito Administrativo: controle e responsabilidade; Constituição',''),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-15','Estatuto, Plano de Cargos e Português',''),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-16','Simulado completo: 70 questões e discursiva',''),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-17','Correção e revisão de erros','Último dia com matéria nova'),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-18','Revisão leve e logística','Nada de matéria nova'),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-19','Viagem e revisão de erros','Nada de matéria nova'),
('c0c0c0c0-2026-1220-0000-000000000001','2026-12-20','PROVA','Tarde, duração de 4h30') on conflict(contest_id,day,title) do nothing;
