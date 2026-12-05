# Décisions techniques

Ce journal consigne les choix structurants du projet, au format ADR allégé :
contexte, options envisagées, décision et conséquences. Une décision remplacée
n'est pas effacée : elle est marquée « Remplacée par ADR-XXX ».

| #                                                                               | Décision                                                             | Statut   |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------- |
| [001](#adr-001--monorepo-avec-pnpm-workspaces)                                  | Monorepo avec pnpm workspaces                                        | Acceptée |
| [002](#adr-002--worker-séparé-bullmq-et-redis)                                  | Worker séparé, BullMQ et Redis                                       | Acceptée |
| [003](#adr-003--domaine-métier-pur-dans-packagescore)                           | Domaine métier pur dans `packages/core`                              | Acceptée |
| [004](#adr-004--disponibilité-calculée-par-vérifications)                       | Disponibilité calculée par vérifications                             | Acceptée |
| [005](#adr-005--authentification-maison-à-un-administrateur)                    | Authentification maison à un administrateur                          | Acceptée |
| [006](#adr-006--canaux-dalerte-globaux-et-outbox)                               | Canaux d'alerte globaux et outbox                                    | Acceptée |
| [007](#adr-007--rétention-par-purge-par-lots-et-agrégats-journaliers)           | Rétention : purge par lots et agrégats journaliers                   | Acceptée |
| [008](#adr-008--tailwind-shadcnui-et-recharts)                                  | Tailwind, shadcn/ui et Recharts                                      | Acceptée |
| [009](#adr-009--tests-dintégration-avec-testcontainers)                         | Tests d'intégration avec Testcontainers                              | Acceptée |
| [010](#adr-010--déploiement-sur-vps-avec-docker-compose-et-caddy)               | Déploiement sur VPS avec Docker Compose et Caddy                     | Acceptée |
| [011](#adr-011--typescript-60-résolution-bundler-et-paquets-internes-en-source) | TypeScript 6.0, résolution « Bundler » et paquets internes en source | Acceptée |
| [012](#adr-012--configuration-validée-au-démarrage-avec-zod)                    | Configuration validée au démarrage avec Zod                          | Acceptée |
| [013](#adr-013--mise-en-pause-dun-moniteur-en-incident)                         | Mise en pause d'un moniteur en incident                              | Acceptée |
| [014](#adr-014--règles-de-calcul-des-statistiques)                              | Règles de calcul des statistiques                                    | Acceptée |
| [015](#adr-015--prisma-7-adaptateur-pg-et-contraintes-sql-manuelles)            | Prisma 7, adaptateur pg et contraintes SQL manuelles                 | Acceptée |
| [016](#adr-016--seed-avec-historique-de-démonstration)                          | Seed avec historique de démonstration                                | Acceptée |
| [017](#adr-017--exécution-des-vérifications-http)                               | Exécution des vérifications HTTP                                     | Acceptée |
| [018](#adr-018--envoi-des-alertes)                                              | Envoi des alertes                                                    | Acceptée |
| [019](#adr-019--statistiques-calculées-en-sql)                                  | Statistiques calculées en SQL                                        | Acceptée |
| [020](#adr-020--page-de-statut--rendu-serveur-isr-et-identité-visuelle)         | Page de statut : rendu serveur, ISR et identité visuelle             | Acceptée |

---

## ADR-001 : Monorepo avec pnpm workspaces

**Contexte.** Le projet comporte deux applications (web, worker) qui partagent du
code : logique métier, accès aux données, schémas de configuration et de files.

**Options.**

- _pnpm workspaces seul_ : rapide, résolution stricte des dépendances (un paquet ne
  peut pas utiliser une dépendance qu'il ne déclare pas).
- _pnpm + Turborepo_ : cache des tâches et exécution incrémentale, mais une couche
  de configuration supplémentaire.
- _npm workspaces_ : rien à installer, mais plus lent et plus permissif.

**Décision.** pnpm workspaces seul.

**Conséquences.** À l'échelle de 2 applications et 3 paquets, les tâches restent
rapides sans cache. Turborepo pourra s'ajouter plus tard sans réorganiser le dépôt.

## ADR-002 : Worker séparé, BullMQ et Redis

**Contexte.** Les vérifications doivent tourner en continu, indépendamment du
trafic web. Une application Next.js n'est pas faite pour exécuter des tâches
planifiées de longue durée, surtout si elle est répliquée.

**Options.**

- _Cron dans l'application web_ : simple, mais doublons dès qu'on a deux instances
  et aucune reprise sur erreur.
- _Worker + planification en base (polling Postgres)_ : une dépendance de moins,
  mais il faut réécrire verrous, reprises et concurrence.
- _Worker + BullMQ/Redis_ : planification répétée (`upsertJobScheduler`),
  retries avec backoff, concurrence réglable, outillage mûr.

**Décision.** Worker Node.js séparé, BullMQ sur Redis. Postgres reste la source de
vérité : Redis ne contient que des files. L'application web signale les
modifications de moniteurs via une file `control`, et le worker réconcilie aussi
la base et les plannings au démarrage puis toutes les 5 minutes.

**Conséquences.** Un service de plus à opérer (Redis, en `noeviction`, comme
l'exige BullMQ). En contrepartie, la perte d'un message ou un Redis vidé ne
provoque pas de dérive durable : la réconciliation reconstruit l'état.

## ADR-003 : Domaine métier pur dans `packages/core`

**Contexte.** Les règles qui comptent (ouverture d'incident après N échecs,
résolution, calcul de disponibilité, percentiles) doivent être fiables et
testables isolément.

**Options.**

- Logique dans les handlers du worker, testée avec Prisma/Redis mockés.
- Paquet de domaine pur, sans aucune dépendance d'infrastructure.

**Décision.** `packages/core` ne dépend ni de Prisma, ni de BullMQ, ni de Next.js.
La machine d'incidents est une fonction pure
`evaluate(state, result, config) → { nextState, events }`. Le worker se charge des
entrées-sorties : lecture de l'état, persistance, envoi des notifications.

**Conséquences.** Tests unitaires rapides et exhaustifs. Le worker reste une
couche mince d'orchestration.

## ADR-004 : Disponibilité calculée par vérifications

**Contexte.** « Disponibilité » peut se définir de plusieurs façons, et la
définition retenue change les chiffres affichés publiquement.

**Options.**

- _Par vérifications_ : `vérifications réussies / vérifications totales`.
- _Par durée d'incident_ : `1 − durée en incident / période`.

**Décision.** Par vérifications.

**Conséquences.** Le calcul est exact et s'agrège trivialement par jour
(`DailyStat.upChecks / totalChecks`). Les échecs isolés qui n'ouvrent pas
d'incident (sous le seuil N) comptent quand même comme indisponibilité : le
chiffre est plus honnête qu'un calcul basé sur les incidents.

## ADR-005 : Authentification maison à un administrateur

**Contexte.** La v1 n'a qu'un seul utilisateur : l'administrateur.

**Options.**

- _Auth.js v5 (credentials)_ : standard, mais lourd et peu adapté au mode
  identifiant + mot de passe ; utile surtout pour OAuth.
- _Session maison_ : mot de passe haché en argon2, cookie de session signé
  (`jose`), `httpOnly`, `secure`, `sameSite=lax`.

**Décision.** Session maison. Le compte administrateur est créé par le seed à
partir des variables d'environnement.

**Conséquences.** Peu de code, entièrement maîtrisé et explicable. Passer à
Auth.js deviendra pertinent si OAuth ou le multi-utilisateur arrivent.

## ADR-006 : Canaux d'alerte globaux et outbox

**Contexte.** Les alertes (email, Telegram) ne doivent ni se perdre ni partir en
double, même si le worker redémarre au mauvais moment.

**Options de routage.** Canaux globaux, ou canaux choisis par moniteur.

**Décision.**

- Routage : chaque incident notifie tous les canaux actifs.
- Fiabilité : patron _outbox_. Les lignes `Notification` sont écrites dans la
  même transaction que l'ouverture ou la fermeture de l'incident, puis envoyées
  par une file avec retries. Une contrainte unique
  `(incidentId, channelId, event)` garantit l'idempotence.

**Conséquences.** Le routage par moniteur pourra s'ajouter avec une table de
liaison, sans changer le mécanisme d'envoi.

## ADR-007 : Rétention par purge par lots et agrégats journaliers

**Contexte.** Un moniteur vérifié toutes les 30 s produit 2 880 résultats par
jour. Avec une vingtaine de moniteurs, on dépasse 1,7 M de lignes par mois.

**Options.**

- _Purge par lots_ : `DELETE` des résultats de plus de 30 jours, par tranches.
- _Partitionnement mensuel natif_ : suppression instantanée par `DROP PARTITION`,
  mais Prisma le gère mal (migrations SQL manuelles, job de création des
  partitions).
- _TimescaleDB_ : très adapté aux séries temporelles, mais surdimensionné ici.

**Décision.** Détail conservé 30 jours, purge quotidienne par lots. Agrégats
journaliers (`DailyStat` : total, réussites, moyenne, p95) conservés
indéfiniment. Index `(monitorId, checkedAt DESC)` pour les lectures, `(checkedAt)`
pour la purge.

**Conséquences.** Les p95 sur 7 et 30 jours se calculent sur le détail ; la barre
de 90 jours lit les agrégats. Si le volume augmente fortement, le
partitionnement reste une évolution possible.

## ADR-008 : Tailwind, shadcn/ui et Recharts

> **Remplacée en partie par ADR-021** : ni shadcn/ui ni Recharts au final.

**Contexte.** Il faut une interface d'administration soignée sans y passer un
temps disproportionné, et une page de statut légère qui fonctionne sans JS.

**Décision.** Tailwind CSS partout ; quelques composants shadcn/ui pour
l'administration ; Recharts pour les courbes de temps de réponse. La page de
statut n'utilise que des Server Components et du HTML/SVG statique.

**Alternatives écartées.** CSS Modules + uPlot : plus léger, plus lent à
développer.

## ADR-009 : Tests d'intégration avec Testcontainers

**Contexte.** Les repositories et l'index unique partiel (« un seul incident
ouvert par moniteur ») doivent être testés sur un vrai Postgres.

**Options.** Testcontainers, ou un service Postgres déclaré dans GitHub Actions.

**Décision.** Testcontainers : chaque suite démarre son propre Postgres, de la même
façon en local et en CI.

**Conséquences.** Docker est requis pour lancer les tests d'intégration ; les
tests unitaires restent indépendants.

## ADR-010 : Déploiement sur VPS avec Docker Compose et Caddy

**Contexte.** Le service doit tourner en permanence (worker + Redis) à coût
réduit, et illustrer la partie « infra » du portfolio.

**Options.** Plateforme managée (Railway, Fly.io) ou VPS.

**Décision.** VPS avec Docker Compose ; Caddy en reverse proxy (HTTPS
automatique) ; images construites par la CI et publiées sur GitHub Container
Registry.

**Conséquences.** L'exploitation (mises à jour, sauvegardes de Postgres) est à
notre charge et documentée dans le README.

## ADR-011 : TypeScript 6.0, résolution « Bundler » et paquets internes en source

**Contexte.** TypeScript 7 est sorti, mais `typescript-eslint` (8.x) ne supporte que
`< 6.1`. Par ailleurs, tout le code passe par un outil de build : Next.js pour le
web, un bundler pour le worker, Vitest pour les tests.

**Décision.**

- TypeScript épinglé en `~6.0.x` jusqu'à ce que l'écosystème de lint supporte la 7.
- `moduleResolution: "Bundler"` : pas d'extensions `.js` dans les imports.
- Les paquets internes (`@vigie/*`) exposent directement leurs sources `.ts`
  (« internal packages ») : aucune étape de build intermédiaire. Next.js les
  transpile via `transpilePackages`, le worker est empaqueté pour la production.

**Conséquences.** Démarrage et rechargement à chaud simples. Les paquets internes
ne sont pas publiables tels quels sur npm, ce qui n'est pas un objectif.

## ADR-012 : Configuration validée au démarrage avec Zod

**Contexte.** Une variable d'environnement manquante ou mal formée doit faire
échouer le démarrage immédiatement, avec un message clair, plutôt que de
provoquer une erreur obscure plus tard.

**Décision.** Chaque application définit un schéma Zod de son environnement et
l'analyse au démarrage avec `parseEnv` (`@vigie/shared`), qui liste toutes les
erreurs d'un coup. Les champs communs (URL Postgres, URL Redis, niveau de log)
sont définis une seule fois. Toutes les variables sont documentées dans
`.env.example`.

**Conséquences.** Le code applicatif reçoit une configuration typée ; aucun
accès direct à `process.env` en dehors des modules `env.ts`.

## ADR-013 : Mise en pause d'un moniteur en incident

**Contexte.** Si l'on met en pause un moniteur dont l'incident est ouvert, plus
aucune vérification ne viendra le résoudre : l'incident resterait ouvert
indéfiniment sur la page de statut.

**Options.**

- Laisser l'incident ouvert jusqu'à la reprise.
- Le fermer en envoyant une alerte « résolu », ce qui serait faux : le service
  n'est peut-être pas rétabli.
- Le fermer sans alerte, avec un motif explicite.

**Décision.** La pause ferme l'incident avec le motif `MONITOR_PAUSED`, sans
notification. Seuls les motifs `INCIDENT_OPENED` et `RECOVERED` déclenchent une
alerte (`shouldNotify`). À la reprise, le moniteur repart de l'état `PENDING`,
compteur d'échecs à zéro. Un résultat qui arrive après la pause (vérification
déjà en cours) est ignoré.

**Conséquences.** L'historique reste cohérent et les alertes ne mentent jamais.

## ADR-014 : Règles de calcul des statistiques

**Contexte.** Plusieurs détails de calcul changent les chiffres affichés et
doivent être explicites.

**Décisions.**

- **Temps de réponse** : moyenne et p95 calculés sur les vérifications réussies
  uniquement. La durée d'un timeout est le délai configuré, pas une mesure du
  service ; l'inclure fausserait les deux indicateurs.
- **Percentile** : méthode du rang le plus proche (_nearest rank_). Le p95 est
  toujours une valeur réellement observée, jamais une interpolation.
- **Jours** : toutes les agrégations journalières utilisent des jours UTC.
- **Affichage** : la disponibilité est arrondie à l'inférieur (99,996 % s'affiche
  « 99,99 % ») pour ne jamais surévaluer le service.
- **Barre d'historique** : un jour est « opérationnel » à partir de 99,5 %,
  « dégradé » à partir de 95 %, en « panne » en dessous. Un échec isolé sur 2 880
  vérifications (99,97 %) reste donc vert.
- **Agrégats de plusieurs jours** : on additionne les compteurs puis on divise ;
  on ne fait jamais la moyenne des pourcentages journaliers, qui donnerait le
  même poids à un jour de 10 vérifications et à un jour de 2 880.

## ADR-015 : Prisma 7, adaptateur pg et contraintes SQL manuelles

**Contexte.** Au démarrage du projet, l'étiquette `latest` de Prisma pointe vers
une version candidate de la 8.0. Par ailleurs, certaines règles d'intégrité ne
s'expriment pas dans le schéma Prisma.

**Décisions.**

- **Version** : Prisma 7.10 (dernière version stable), sans moteur Rust : le
  client passe par l'adaptateur `@prisma/adapter-pg` (node-postgres). Le client
  est généré en TypeScript dans `src/generated/` (non versionné).
- **Configuration** : `prisma.config.ts` charge le `.env` unique à la racine du
  monorepo.
- **Contraintes manuelles** ajoutées à la migration initiale :
  - index unique partiel `Incident(monitorId) WHERE resolvedAt IS NULL` : au plus
    un incident ouvert par moniteur, garanti même en cas de concurrence ;
  - contraintes `CHECK` qui reprennent les règles de validation (intervalle de
    30 à 600 s, délai inférieur à l'intervalle, compteurs cohérents, incident
    résolu après son début).

**Vérifications.** `prisma migrate diff` ne détecte aucune dérive : Prisma ne
cherche pas à supprimer ces objets lors des migrations suivantes. Les tests
d'intégration vérifient chacune de ces contraintes sur un vrai Postgres.

**Conséquences.** La validation applicative (Zod) reste la première barrière et
donne des messages clairs ; la base est le dernier rempart.

## ADR-016 : Seed avec historique de démonstration

**Contexte.** Sans historique, la page de statut d'une installation neuve est
vide pendant des semaines : elle ne montre rien de la barre de 90 jours.

**Décision.** Le seed crée le compte administrateur, une page `/status/demo` et
quatre moniteurs publics, dont un qui échoue volontairement (`503`) pour montrer
les incidents. Avec `SEED_DEMO_HISTORY=true`, il génère aussi 89 jours passés
de statistiques journalières et quelques incidents résolus, de façon
déterministe (PRNG à graine fixe). Les incidents synthétiques sont marqués
« Synthetic demo incident ».

**Conséquences.** Démonstration immédiate en local et pour les captures. En
production, `SEED_DEMO_HISTORY` reste à `false` : seules des données réelles
apparaissent.

## ADR-017 : Exécution des vérifications HTTP

**Contexte.** La façon de mesurer et d'enregistrer une vérification détermine la
fiabilité des statistiques et des alertes.

**Décisions.**

- **Client HTTP** : `fetch` natif de Node.js (undici), sans dépendance. Les
  redirections sont suivies.
- **Temps de réponse** : mesuré jusqu'à la réception des en-têtes. C'est la
  latence du service, indépendante de la taille de la page.
- **Délai d'expiration** : `AbortSignal.timeout` couvre toute la vérification,
  lecture du corps comprise.
- **Mot-clé** : corps lu en flux, au plus 1 Mo, arrêt dès que le mot-clé est
  trouvé. Un mot-clé coupé entre deux paquets est quand même détecté.
- **Classification des erreurs** : la chaîne `cause` de l'erreur est parcourue
  pour la ranger dans une catégorie stable (`TIMEOUT`, `DNS`, `CONNECTION`,
  `TLS`…), affichée dans les alertes et l'administration.
- **Pas de retry** : un échec est un résultat, pas une erreur à rejouer. Les
  retries masqueraient les pannes intermittentes ; la règle des N échecs
  consécutifs joue déjà ce rôle de filtre.
- **Enregistrement atomique** : résultat, état du moniteur et incident sont
  écrits dans une seule transaction, la ligne du moniteur étant verrouillée
  (`SELECT … FOR UPDATE`). Un test lance 5 échecs en parallèle et vérifie qu'un
  seul incident s'ouvre.
- **Configuration lue à chaque exécution** : une modification de l'URL ou du
  délai s'applique dès la vérification suivante. Seul un changement
  d'intervalle demande de resynchroniser la planification.
- **Réconciliation sans effet de bord** : un planning dont l'intervalle est déjà
  correct n'est pas réécrit, ce qui évite de décaler les vérifications toutes
  les 5 minutes.

**Conséquences.** Le worker est sans état : on peut le redémarrer à tout moment.
L'arrêt propre (`SIGTERM`) laisse terminer les vérifications en cours.

**Limite connue.** `fetch` refuse par spécification certains ports réputés
dangereux (25, 6000, etc.). Un moniteur sur l'un de ces ports échoue avec
l'erreur « bad port ». Ce cas est rare pour des sites et des API ; une
vérification TCP (hors périmètre v1) le couvrira.

## ADR-018 : Envoi des alertes

**Contexte.** Une alerte perdue fait rater une panne ; une alerte envoyée sans
incident réel (transaction annulée) fait perdre confiance dans l'outil.

**Décisions.**

- **Outbox transactionnelle** : les lignes `Notification` (une par canal actif)
  sont créées dans la transaction qui ouvre ou ferme l'incident. Le job d'envoi
  est ajouté juste après la validation de la transaction.
- **Filet de sécurité** : une tâche de maintenance relance chaque minute les
  notifications restées `PENDING` depuis plus de 2 minutes (job perdu lors d'un
  arrêt). L'id du job est l'id de la notification : BullMQ ignore les doublons.
- **Retries** : 5 tentatives avec backoff exponentiel (30 s, 1, 2, 4 min), assez
  pour absorber une courte panne du serveur SMTP ou de Telegram. Après la
  dernière, la notification passe à `FAILED` avec la dernière erreur, visible
  dans l'administration.
- **Erreurs définitives** : un canal dont le fournisseur n'est pas configuré
  (par exemple Telegram sans jeton) échoue immédiatement, sans retry.
- **Au moins une fois** : si le fournisseur accepte le message mais que le
  processus s'arrête avant de l'enregistrer, le retry le renvoie. Une alerte en
  double vaut mieux qu'une alerte manquante.
- **Format** : texte brut, identique pour l'email et Telegram, avec l'heure en
  UTC, la cause, la durée de la panne et un lien vers la page de statut. Pas de
  balisage, donc rien à échapper.
- **Fournisseurs** : SMTP via Nodemailer (n'importe quel fournisseur, Mailpit en
  développement) et API Bot de Telegram via `fetch`. Les secrets restent dans
  l'environnement ; la base ne stocke que les destinataires.

**Vérifications.** Tests contre un vrai serveur SMTP (Mailpit en conteneur) et
un faux serveur d'API Telegram, cycle de vie complet de l'outbox sur Postgres,
et test manuel de bout en bout : panne → incident → email reçu en moins d'une
seconde.

## ADR-019 : Statistiques calculées en SQL

**Contexte.** Les règles de calcul sont définies et testées dans `@vigie/core`
(ADR-014). Appliquées en JavaScript, elles obligeraient à charger jusqu'à
86 400 résultats par moniteur pour un p95 sur 30 jours.

**Options.**

- Charger les résultats bruts et appeler `summarizeChecks`.
- Écrire les agrégations en SQL (`count … FILTER`, `avg`,
  `percentile_disc(0.95) WITHIN GROUP`) et laisser Postgres utiliser l'index
  `(monitorId, checkedAt)`.

**Décision.** Agrégations en SQL, avec `core` comme spécification de
référence : un test d'intégration insère 1 440 résultats pseudo-aléatoires et
vérifie que l'agrégat SQL est identique à `summarizeChecks`.
`percentile_disc` correspond exactement à la méthode du rang le plus proche.

**Détails.**

- **Agrégation quotidienne** (00:10 UTC) : `INSERT … ON CONFLICT DO UPDATE` sur
  les 3 derniers jours, ce qui absorbe les résultats tardifs. Au démarrage, le
  worker ré-agrège toute la période de rétention pour rattraper un arrêt
  prolongé. L'opération est idempotente.
- **Purge** (00:30 UTC) : suppression par lots de 10 000 lignes pour garder des
  transactions courtes. La limite est un début de journée : un jour n'est jamais
  purgé à moitié. `RETENTION_DAYS` vaut au moins 30, car les statistiques sur
  30 jours lisent les résultats bruts.
- **Historique de 90 jours** : les jours passés viennent de `DailyStat`, hier et
  aujourd'hui des résultats bruts (aujourd'hui est incomplet, et hier n'est pas
  encore agrégé avant 00:10). Les deux sources ne se recouvrent jamais : aucun
  double comptage, ce qu'un test vérifie.
- **Courbes de l'administration** : regroupement en intervalles fixes avec
  `date_bin`.
- **Fuseau** : les horodatages sont stockés en UTC sans fuseau ; toutes les
  bornes de jour sont en UTC.

## ADR-020 : Page de statut : rendu serveur, ISR et identité visuelle

**Contexte.** La page de statut est consultée précisément quand quelque chose
ne va pas : elle doit être rapide, robuste et lisible sans JavaScript, même si
la base est sollicitée.

**Décisions techniques.**

- **Server Components uniquement** : aucun composant client. Les infobulles de
  la barre d'historique sont en CSS pur (`:hover`), les détails de temps de
  réponse dans un `<details>` natif, et le rafraîchissement automatique passe
  par `<meta http-equiv="refresh" content="60">`.
- **ISR** : `revalidate = 60` avec un `generateStaticParams` vide. Chaque page
  est générée à sa première visite, puis servie depuis le cache. Mesures en
  production locale : 0,9 s au premier rendu, puis 20 à 40 ms. Un pic de
  visiteurs pendant une panne ne touche donc pas la base. Le build ne demande
  aucune variable d'environnement.
- **Quatre requêtes par rendu** : page et moniteurs, historique, statistiques
  par fenêtre, incidents.
- **Poids** : la barre répète 90 éléments par service. Des classes courtes
  (`.tick`) et une seule infobulle par jour ramènent la page de démo de 367 à
  142 Ko (11 Ko compressés).
- **Accessibilité** : chaque barre est une image avec un résumé textuel
  (« 85 jours opérationnels, 2 dégradés… ») plutôt que 90 éléments lus un à
  un ; focus visible, `prefers-reduced-motion` respecté, contrastes vérifiés
  en modes clair et sombre.
- **Heures en UTC**, affichées comme telles : le rendu serveur ne connaît pas
  le fuseau du visiteur, et une heure explicite vaut mieux qu'une heure fausse.

**Identité visuelle.** « Vigie » désigne le poste de guet d'un navire. La page
est pensée comme un journal de veille :

- **la phrase d'état est l'élément fort** : en Archivo étendu, très grande, elle
  nomme le service en panne quand il n'y en a qu'un (« Site d’exemple est
  en panne. »), car c'est ce que le visiteur vient chercher ;
- **la couleur ne porte que l'état** : fond brume, texte encre de rade, et
  trois signaux (vert, ambre, rouge). Le fanal à côté du titre ne pulse qu'en
  cas de panne ;
- **une seule famille**, Archivo, dont l'axe de largeur distingue les titres
  du texte, avec des chiffres tabulaires pour les pourcentages ;
- **pas de cartes** : des lignes séparées par des filets, alignées à gauche.

**Données de démo.** Le moniteur de démonstration en panne permanente a été
remplacé par un point d'accès qui répond `503` une fois sur dix
(`httpbin.org/status/200:9,503:1`). Avec la règle des 3 échecs, un incident
s'ouvre et se résout tous les quelques jours, ce qui montre les deux types
d'alerte sans inonder la page ni la boîte mail.

## ADR-021 : Administration : authentification, formulaires et graphiques

**Contexte.** L'administration est réservée à un ou quelques administrateurs.
Elle doit rester simple, mais un formulaire de connexion exposé sur Internet
doit résister aux attaques courantes.

**Authentification.**

- **Session sans état** : un JWT HS256 (jose) signé avec `SESSION_SECRET`,
  valable 7 jours, dans un cookie `httpOnly`, `SameSite=Lax`, et `Secure` quand
  `PUBLIC_BASE_URL` est en HTTPS. Il n'y a pas de table de sessions : la
  déconnexion supprime le cookie, et changer le secret déconnecte tout le monde.
- **Mots de passe** hachés en argon2id (`@node-rs/argon2`). Quand l'email est
  inconnu, un hachage factice est quand même vérifié : la réponse prend le même
  temps et ne révèle pas quels comptes existent.
- **Limitation** : 5 tentatives par IP sur 15 minutes (compteur Redis à fenêtre
  fixe). Si Redis est indisponible, la limite est levée plutôt que de bloquer
  l'administrateur.
- **Défense en profondeur** : `proxy.ts` redirige les visiteurs anonymes de
  `/admin`, mais chaque page et chaque Server Action revérifie la session
  (`requireAdmin`), car une action peut être appelée directement.
- **Redirection après connexion** limitée aux chemins `/admin`, pour empêcher
  toute redirection ouverte via `?next=`.

**Formulaires.** Ils utilisent les Server Actions et `useActionState`, et sont
validés par les mêmes schémas Zod que le domaine (`monitorConfigSchema`,
`notificationChannelSchema`). Ils fonctionnent sans JavaScript. Comme React
réinitialise un formulaire après une action, la clé du `<form>` dépend de l'état
renvoyé : en cas d'erreur, les champs, y compris les `<select>`, reprennent
les valeurs saisies.

**Prise en compte par le worker.** Après une création, une modification, une
pause ou une suppression, l'application publie un message `monitor-changed` sur
la file `control`, et le worker met à jour la planification. Si Redis est
indisponible, la réconciliation périodique (toutes les 5 minutes) rattrape
l'écart.

**Graphique en SVG serveur.** Recharts ajouterait environ 100 Ko de JavaScript
pour une seule courbe. Le graphique des temps de réponse (moyenne et p95) est
donc calculé côté serveur (`lib/chart.ts`, testé) et rendu en SVG. Un trou dans
les données coupe la courbe, et les points isolés sont dessinés comme des
points. Pour la même raison, shadcn/ui n'est pas utilisé : quelques classes
Tailwind (`.field`, `.btn-*`) suffisent pour une dizaine d'écrans.

## ADR-022 : Interface en français

**Contexte.** Le public visé est francophone. Le code, les commentaires et les
commits restent en anglais, comme dans la plupart des projets.

**Décision.** Tout ce que lit un utilisateur est en français : page de statut,
administration, messages d'erreur, alertes email et Telegram, données de démo.
Il n'y a pas de bibliothèque d'internationalisation : une seule langue ne la
justifie pas.

- **Formats** : `Intl` avec la locale `fr-FR` pour les dates et les nombres
  (« samedi 5 décembre 2026 », « 1 234 ms »), et `99,95 %` avec une espace
  insécable pour les pourcentages. Les heures restent en UTC (ADR-020).
- **Validation** : les schémas Zod du domaine portent leurs propres messages
  en français. Les messages génériques (« Trop petit : nombre doit être >=1 »)
  sont remplacés, champ par champ, par des phrases qui disent quoi saisir
  (`lib/validation-messages.ts`, testé). La locale française de Zod sert de
  filet pour les autres cas.

**Conséquences.** Ajouter une langue demanderait d'extraire les textes dans des
catalogues (next-intl par exemple). Les textes sont aujourd'hui regroupés par
composant, ce qui garde cette migration simple.

## ADR-023 : Images de production

**Contexte.** ADR-010 prévoit des images construites par la CI et déployées
avec Docker Compose. Les paquets internes exposent leurs sources TypeScript
(ADR-011), que Node ne peut pas exécuter depuis `node_modules`.

**Décision.** Un seul `Dockerfile` multi-étapes : une étape de build commune,
puis trois images légères basées sur `node:22-alpine`, qui s'exécutent avec
l'utilisateur `node`.

- **web** : sortie `standalone` de Next.js. Elle ne contient que les fichiers
  réellement utilisés par le serveur (traçage depuis la racine du monorepo).
- **worker** : esbuild empaquette le worker et les paquets `@vigie/*` dans un
  seul fichier (`dist/main.js`, avec source maps). Les paquets tiers restent
  externes et sont installés par `pnpm deploy --prod` dans un `node_modules`
  à plat. Ceux qu'importe le code empaqueté (Prisma, argon2) sont déclarés
  comme dépendances directes du worker.
- **tools** : le paquet `@vigie/db` avec la CLI Prisma et tsx, pour les
  migrations et le seed. Il est exécuté une fois par le service `migrate`,
  dont dépendent le web et le worker (`service_completed_successfully`) : une
  mise à jour applique ses migrations avant de démarrer le nouveau code.

**Santé.** Chaque image applicative a un `HEALTHCHECK` (`/api/health` pour le
web, `/health` pour le worker) qui vérifie aussi la base et Redis. Le compose
attend ces états, et le worker dispose de 30 secondes pour terminer les
vérifications en cours à l'arrêt.

**CI.** La CI construit les trois images, démarre la pile complète avec ces
images (`docker compose up --wait`), lance le seed, interroge la page de
statut, l'admin et les deux healthchecks, puis publie les images sur GHCR
(`latest` et `sha-<commit>`) uniquement pour `main`. Les images publiées sont
donc celles qui ont été testées.

**Conséquences.** L'image tools embarque les dépendances de développement du
paquet db (environ 200 Mo compressés). Elle ne tourne que quelques secondes à
chaque déploiement. Le seed garde le même comportement en production : avec
`SEED_DEMO=false`, il crée l'administrateur et une page de statut vide.
