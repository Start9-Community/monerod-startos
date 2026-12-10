import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '0.18.5.4:8',
  releaseNotes: {
    en_US:
      'Backups now keep wallet files whose names match the node’s peer-state files. Run a new backup to capture any wallet data an older backup skipped.',
    es_ES:
      'Las copias de seguridad ya conservan los archivos de monedero cuyos nombres coinciden con los archivos de estado de pares del nodo. Haga una nueva copia para incluir los datos del monedero que una copia anterior haya omitido.',
    de_DE:
      'Backups sichern jetzt auch Wallet-Dateien, deren Namen mit den Peer-Statusdateien des Knotens übereinstimmen. Erstellen Sie ein neues Backup, um Wallet-Daten zu sichern, die ein älteres Backup ausgelassen hat.',
    pl_PL:
      'Kopie zapasowe uwzględniają teraz pliki portfela o tych samych nazwach co pliki stanu peerów węzła. Utwórz nową kopię, aby zapisać dane portfela pominięte we wcześniejszej kopii.',
    fr_FR:
      'Les sauvegardes conservent désormais les fichiers de portefeuille dont le nom correspond à un fichier d’état des pairs du nœud. Créez une nouvelle sauvegarde pour inclure les données du portefeuille omises par une sauvegarde précédente.',
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
  },
})
