import {
  Code,
  Foreign,
  type CaseStudyContent,
} from '@/content/case-study-content';

// The owner's sign-off on this locale's text. The launch guard blocks the
// launch while it is false.
export const signedOff: boolean = false;

export const content = {
  summary: (
    <>
      Una app autoalojada que publica en Discord en cuanto un artista que sigo
      lanza algo, con <Foreign>featurings</Foreign> y canciones{' '}
      <Foreign>deluxe</Foreign> incluidos.
    </>
  ),
  readingMinutes: 10,
  chapters: {
    problem: () => ({
      intro: (
        <>
          Las apps de streaming te avisan cuando un artista publica un álbum.
          Casi nunca te avisan cuando ese artista aparece como invitado en la
          canción de otro, o cuando una edición <Foreign>deluxe</Foreign> agrega
          canciones a un disco que ya tienes. Quería un mensaje, en un canal de
          Discord que ya leo, por cada una de esas cosas. Drop-tracker busca
          lanzamientos de forma programada, recuerda lo que ya anunció y publica
          cada uno una sola vez.
        </>
      ),
      body: (
        <>
          <p>
            También sigue a productores, además de artistas, y cubre los{' '}
            <Foreign>featurings</Foreign> y los créditos de producción que
            Spotify o el artista ocultan. Está pensado para que una persona lo
            ejecute: una instancia, un canal de Discord para las alertas y una
            frase de acceso opcional delante de la API.
          </p>
        </>
      ),
    }),
    demo: (kit) => ({
      intro:
        'Se agrega un artista a la lista de seguimiento y después llega la alerta a Discord. Es todo el recorrido, de la interfaz a la notificación, y la descripción en texto debajo del video dice lo que muestra.',
      body: kit.block('video'),
    }),
    architecture: (kit) => ({
      intro: (
        <>
          Un solo binario de Go sirve la API y ejecuta el{' '}
          <Foreign>scheduler</Foreign>. PostgreSQL guarda la lista de
          seguimiento y un <Foreign>outbox</Foreign> con las alertas pendientes
          de envío, así una alerta que aún no salió sobrevive a un reinicio.
        </>
      ),
      body: (
        <>
          {kit.block('layers')}
          <p>
            El <Foreign>scheduler</Foreign> consulta dos fuentes, MusicBrainz y
            Deezer, cada 15 minutos por defecto y guarda lo que encuentra en
            PostgreSQL. El notificador lee el <Foreign>outbox</Foreign> y
            publica cada alerta en Discord mediante un{' '}
            <Foreign>webhook</Foreign>, y marca una alerta como enviada solo
            cuando Discord la ha aceptado. La respuesta de{' '}
            <Code>GET /status</Code>, que muestra cómo salieron las últimas
            consultas de cada fuente, tiene un contrato escrito: el cliente de
            la API de la interfaz está tipado contra ese documento, y las
            estructuras de respuesta en Go deben coincidir con él carácter por
            carácter, así que renombrar un campo es un cambio deliberado hecho
            en ambos lados.
          </p>
        </>
      ),
    }),
    'ci-pipeline': (kit) => ({
      intro: (
        <>
          Cada <Foreign>push</Foreign> y cada <Foreign>pull request</Foreign>{' '}
          ejecuta un mismo flujo de trabajo de 14 <Foreign>jobs</Foreign>,
          agrupados en etapas. La etapa Verificaciones ejecuta{' '}
          <Code>go vet</Code>, el <Foreign>linter</Foreign> y las dos suites de
          pruebas, la del <Foreign>backend</Foreign> y la del{' '}
          <Foreign>frontend</Foreign>. La etapa Seguridad busca en el
          repositorio secretos subidos por error y vulnerabilidades conocidas.
          La etapa Base de datos y arranque comprueba que cada migración se
          aplica sin errores y que la versión anterior sigue arrancando con el
          esquema nuevo. La etapa Compilación y escaneo construye la imagen solo
          cuando todo lo anterior ha pasado, y luego la escanea. La etapa
          Publicación crea una versión, y solo en un <Foreign>push</Foreign> a{' '}
          <Code>main</Code> que traiga una funcionalidad o una corrección. La
          etapa Despliegue corre solo cuando se creó un{' '}
          <Foreign>release</Foreign>. Dos <Foreign>jobs</Foreign> corren
          únicamente en <Foreign>pull requests</Foreign>: uno reporta la
          cobertura de las pruebas y el otro revisa el título del{' '}
          <Foreign>pull request</Foreign>.
        </>
      ),
      body: (
        <>
          {kit.block('pipeline')}
          <p>
            Tres de esos <Foreign>jobs</Foreign> corren en cada{' '}
            <Foreign>push</Foreign> a propósito: <Code>changes</Code>,{' '}
            <Code>migration-check</Code> y <Code>n1-boot</Code>. La condición
            vive dentro de ellos. <Code>changes</Code> averigua si cambió algún
            archivo de migración, <Code>n1-boot</Code> se salta sus pasos cuando
            ninguno cambió y <Code>migration-check</Code> escanea una lista
            vacía y lo dice. No se saltan como <Foreign>jobs</Foreign> completos
            porque un <Foreign>job</Foreign> omitido también omite a todos los
            que lo necesitan, y la construcción de la imagen espera por ellos.
          </p>
        </>
      ),
    }),
    infrastructure: (kit) => ({
      intro: (
        <>
          La app corre en Azure Container Apps, aprovisionada con Terraform: una
          app de contenedor limitada a una sola réplica, un servidor de
          PostgreSQL administrado y los secretos que la app lee. Un módulo
          pequeño de <Foreign>bootstrap</Foreign>, aplicado una vez a mano y
          nunca destruido, guarda el estado de Terraform en almacenamiento de
          blobs y la identidad con la que inicia sesión GitHub Actions.
        </>
      ),
      body: (
        <>
          <p>
            Esa identidad está federada mediante OIDC, así que un{' '}
            <Foreign>job</Foreign> en <Code>main</Code> inicia sesión en Azure
            sin una contraseña ni una clave guardadas. Es una identidad
            administrada y no un registro de aplicación, porque el{' '}
            <Foreign>tenant</Foreign> de la universidad negó las escrituras de
            entidades de servicio y de credenciales. La credencial federada solo
            coincide con <Foreign>jobs</Foreign> simples en <Code>main</Code>.
          </p>
          <p>
            El <Foreign>job</Foreign> de despliegue está escrito para correr
            después de cada <Foreign>release</Foreign>. Planifica el cambio, lo
            aplica, espera hasta unos cinco minutos a que haya una revisión sana
            de la imagen nueva y luego llama a <Code>/ready</Code> en la URL
            pública hasta que responde que está lista.
          </p>
          <p>
            El paso entre el plan y la aplicación es una guarda. Lee el plan
            como JSON y se niega a seguir a menos que el plan esté vacío o sea
            una sola actualización sin recrear la app de contenedor. Un plan que
            toque cualquier otra cosa, la base de datos, la red o la identidad
            por ejemplo, detiene el <Foreign>job</Foreign> antes de aplicar, así
            que un <Foreign>release</Foreign> puede mover la app a una imagen
            nueva y no cambiar nada más.
          </p>
          {kit.block('deployGuard')}
          <p>
            Así están las cosas en el <Foreign>commit</Foreign> enlazado. Probé
            la guarda con planes de prueba y el <Foreign>job</Foreign> de
            despliegue todavía no se había ejecutado en CI: ese{' '}
            <Foreign>commit</Foreign> fue un cambio de CI, así que no creó
            ningún <Foreign>release</Foreign> y el <Foreign>job</Foreign> se
            omitió. Antes de eso, movía cada <Foreign>release</Foreign> a Azure
            a mano, con un cambio de la etiqueta de la imagen y un{' '}
            <Foreign>apply</Foreign> de Terraform. La primera versión del plan
            tenía otra forma: aplicar, revisar la app, hacer un{' '}
            <Foreign>smoke test</Foreign> y destruir todo otra vez. Ahí empezó,
            no es cómo se despliega ahora.
          </p>
        </>
      ),
    }),
    'key-decisions': (kit) => ({
      intro:
        'Cuatro decisiones están escritas como registros de diseño en el repositorio. Cada una nombra el problema, lo que elegí y lo que cuesta.',
      body: (
        <>
          {kit.ladder({
            kind: 'decision',
            title: 'El historial de sondeos vive en memoria, no en una tabla',
            record: '0001',
            problem:
              'La ruta de estado necesita un registro de lo que hizo cada ciclo de sondeo, por fuente. El diseño más obvio, una tabla recortada a las últimas filas, exige una migración y trae dos riesgos de concurrencia, porque dos tareas programadas escribirían en ella con la misma frecuencia: un recorte que borra las filas de la otra fuente y un bloqueo mutuo entre los dos recortes.',
            choice: (
              <>
                Guardar los últimos resultados de cada fuente en un{' '}
                <Foreign>ring buffer</Foreign> dentro del proceso del servidor,
                protegido por un <Foreign>mutex</Foreign>, y apuntar al mismo
                almacén tanto el registrador de sondeos como la ruta de estado.
              </>
            ),
            tradeOff: (
              <>
                El historial se pierde en cada reinicio, que también es cada
                despliegue, así que la interfaz necesita un estado vacío para
                los primeros ciclos. Además supone una sola instancia, porque
                una segunda tendría su propio <Foreign>buffer</Foreign>. Pasar
                después a una tabla significa una migración y una tabla que
                empieza vacía.
              </>
            ),
            target: 'adr0001',
          })}
          {kit.ladder({
            kind: 'decision',
            title: (
              <>
                Un solo <span lang="en">outbox</span>, un solo{' '}
                <span lang="en">lock</span> de envío
              </>
            ),
            record: '0002',
            problem: (
              <>
                El modo de resumen (<Foreign>digest</Foreign>) dio al{' '}
                <Foreign>outbox</Foreign> un segundo emisor, junto al de tiempo
                real. Un envío marca una alerta como enviada solo después de que
                Discord la acepta, y esa marca es idempotente: evita marcar dos
                veces, pero no enviar dos veces. Dos emisores que listen a la
                vez las mismas alertas pendientes las publicarían ambos, y
                activar o desactivar el modo de resumen durante una pasada crea
                justo ese cruce.
              </>
            ),
            choice: (
              <>
                Todo envío toma el único <Foreign>lock</Foreign> en proceso del
                notificador, y el envío del resumen pasó a ser un método del
                notificador en lugar de una <Foreign>goroutine</Foreign> con su
                propia guarda. Un envío que encuentra el <Foreign>lock</Foreign>{' '}
                tomado se salta, y eso es seguro porque el{' '}
                <Foreign>outbox</Foreign> es persistente: la siguiente pasada
                retoma el trabajo.
              </>
            ),
            tradeOff: (
              <>
                Solo vale para una instancia, porque una segunda necesitaría un{' '}
                <Foreign>lock</Foreign> en la base de datos. Un envío largo hace
                que un resumen pendiente se salte y espere a un ciclo posterior.
              </>
            ),
            target: 'adr0002',
          })}
          {kit.ladder({
            kind: 'decision',
            title: 'Confirmar un resumen en dos pasos',
            record: '0003',
            problem:
              'Un resumen sale en bloques. La escritura que confirma un resumen marca sus alertas como enviadas y además adelanta la franja de programación del resumen. Si se ejecutara tras cada bloque, la franja avanzaría con el primero; si el segundo de tres fallara, la siguiente comprobación vería la franja como atendida y el resto esperaría a la siguiente: un día con programación diaria, hasta una semana con la semanal.',
            choice: (
              <>
                Dos consultas. <Code>AckEventsOnly</Code> marca como enviadas
                las alertas de un bloque y no toca ningún ajuste; se ejecuta en
                cada bloque salvo el último. <Code>AckDigestBatch</Code>{' '}
                conserva su forma y se ejecuta una sola vez, en el último
                bloque, así que es la única escritura que mueve la programación.
                Una ejecución que se detiene antes nunca llega a ella, de modo
                que el resumen sigue pendiente y la siguiente comprobación
                continúa con lo que queda en el <Foreign>outbox</Foreign>.
              </>
            ),
            tradeOff:
              'Una cancelación o un tiempo agotado después de que Discord aceptó un bloque, pero antes de marcarlo, lo reenvía en un resumen posterior, ahora con una ventana así por bloque en lugar de una por resumen.',
            target: 'adr0003',
          })}
          {kit.ladder({
            kind: 'decision',
            title: (
              <>
                Un tope de etiquetas aplicado con un{' '}
                <span lang="en">trigger</span>
              </>
            ),
            record: '0004',
            problem: (
              <>
                Un artista puede tener como máximo 10 etiquetas, y la propia
                base de datos debía rechazar una 11.ª incluso si se omite la
                comprobación de la API. Un <Code>CHECK</Code> no puede contar
                filas, y un simple conteo en un <Foreign>trigger</Foreign> tiene
                tres trampas: dos asociaciones concurrentes pueden ver ambas 9 e
                insertar ambas; un <Foreign>trigger</Foreign> previo a la
                inserción se ejecuta antes que <Code>ON CONFLICT</Code>, así que
                volver a asociar una etiqueta que el artista ya tiene falla en
                10 en lugar de no hacer nada; y una fusión que inserta antes de
                borrar llega a tener 11 un momento.
              </>
            ),
            choice: (
              <>
                Un <Foreign>trigger</Foreign> <Code>BEFORE INSERT</Code> sobre
                la tabla <Code>artist_tags</Code> que sale sin hacer nada si el
                vínculo ya existe, bloquea la fila del artista con{' '}
                <Code>FOR NO KEY UPDATE</Code> para que las asociaciones
                concurrentes de un mismo artista hagan cola, y luego cuenta y
                lanza un <Code>check_violation</Code> al llegar a 10. Las
                fusiones nunca insertan: borran o reescriben vínculos, así que
                el conteo no sube durante una.
              </>
            ),
            tradeOff: (
              <>
                Cualquier código que mueva vínculos entre etiquetas debe
                actualizar o borrar primero, nunca insertar y luego borrar. El{' '}
                <Foreign>trigger</Foreign> también necesitó dos correcciones
                posteriores, registradas como enmiendas en el mismo archivo.
              </>
            ),
            target: 'adr0004',
          })}
        </>
      ),
    }),
    bugs: (kit) => ({
      intro:
        'Tres errores, cada uno contado a partir de los dos archivos enlazados junto a él: el que se corrigió y la prueba que lo mantiene corregido.',
      body: (
        <>
          {kit.ladder({
            kind: 'bug',
            title:
              'Una frase de acceso exportada en la terminal no llegaba a nada',
            symptom:
              'La protección con frase de acceso de la instancia seguía inerte y nada lo mostraba.',
            cause: (
              <>
                Una frase de acceso exportada en la terminal no llegaba a nada:
                Compose no reenvía variables del anfitrión que no se le indican,
                y el archivo no citaba ninguna. El comentario registra también
                la otra mitad: el <Code>.env</Code> del operador sin la línea.
              </>
            ),
            fix: (
              <>
                El archivo ahora reenvía <Code>INSTANCE_PASSPHRASE</Code>,
                resuelta primero desde la terminal y después desde el{' '}
                <Code>.env</Code> del proyecto, junto a <Code>env_file</Code>.
              </>
            ),
            guarded: (
              <>
                Cada arranque registra una sola línea que dice si la protección
                está activa o inerte. La de activa nunca incluye la frase ni su
                longitud, la de inerte nombra el archivo <Code>.env</Code>, y
                una prueba fija las tres cosas.
              </>
            ),
            fixTarget: 'composeFile',
            testTarget: 'serverMainTest',
          })}
          {kit.ladder({
            kind: 'bug',
            title:
              'Los errores solo ocultaban contraseñas en cadenas de conexión con forma de URL',
            symptom:
              'Una contraseña en forma de palabra clave y valor, o como parámetro de consulta, quedaba fuera del alcance de la ocultación.',
            cause:
              'El patrón de URL exige una @, así que no puede alcanzar ninguna de las dos formas. La configuración no impone formato a la cadena de conexión y se aceptan ambas.',
            fix: (
              <>
                Un segundo patrón reemplaza cualquier asignación{' '}
                <Code>password=</Code> en todas las grafías que acepta libpq:
                espacios alrededor del <Code>=</Code>, comillas simples,
                mayúsculas o minúsculas. Va después de quitar la parte de URL,
                conserva parámetros vecinos como <Code>sslmode=disable</Code> y
                no depende de la ocultación de ningún <Foreign>driver</Foreign>.
              </>
            ),
            guarded: (
              <>
                Una lista compartida con todas las formas aceptadas de cadena de
                conexión pasa por las dos funciones de ocultación, cada una
                envuelta como error de <Foreign>driver</Foreign> con texto a
                ambos lados; así, una forma añadida para una se comprueba en la
                otra.
              </>
            ),
            fixTarget: 'migrateGo',
            testTarget: 'redactTest',
          })}
          {kit.ladder({
            kind: 'bug',
            title: 'La pasada de notificación que se colgó para siempre',
            symptom: (
              <>
                Todos los ciclos de sondeo siguientes registraban{' '}
                <Code>skipping notify pass: already in progress</Code> mientras
                vivió el proceso, y no se entregó ninguna notificación más.
              </>
            ),
            cause:
              'Sin ningún plazo en toda la cadena, una llamada a la base de datos sobre una conexión que nunca respondía dejaba la pasada colgada para siempre mientras retenía la guarda de notificación.',
            fix: 'Cada llamada a la base de datos de la pasada, la lectura de los ajustes incluida, corre ahora con su propio límite de 10 segundos: por llamada, no por pasada. La cancelación por cierre sigue propagándose.',
            guarded:
              'Unas pruebas con una base de datos que nunca responde comprueban que la pasada termina, que la siguiente del mismo notificador se recupera, que la cancelación sigue propagándose y que una lectura de ajustes sin respuesta no retiene la guarda.',
            fixTarget: 'notifierGo',
            testTarget: 'notifierTimeoutTest',
          })}
        </>
      ),
    }),
    'whats-next': (kit) => ({
      intro: (
        <>
          Drop-tracker corre como una sola instancia a propósito: el{' '}
          <Foreign>lock</Foreign> del envío y el historial de sondeos en memoria
          dependen de ello. Correr una segunda instancia empezaría por mover ese{' '}
          <Foreign>lock</Foreign> a la base de datos.
        </>
      ),
      body: (
        <>
          <p>
            Quedan dos límites menores, ya descritos arriba. En el modo de
            resumen (<Foreign>digest</Foreign>), un bloque que Discord aceptó
            pero que una cancelación o un tiempo agotado impidió marcar como
            enviado sale otra vez en un resumen posterior, una ventana que el
            diseño acepta. Y el <Foreign>job</Foreign> de despliegue no se había
            ejecutado en CI en el <Foreign>commit</Foreign> enlazado: su primera
            ejecución real seguía por delante, y su guarda solo se había probado
            con planes de prueba.
          </p>
          {kit.block('ending')}
        </>
      ),
    }),
  },
} satisfies CaseStudyContent;
