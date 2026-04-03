import { load } from '@azure/app-configuration-provider'
import { DefaultAzureCredential } from '@azure/identity'

const credential = new DefaultAzureCredential()
const connectionString = process.env.AZURE_APP_CONFIG_CONNECTION_STRING

export async function loadAzureConfig() {
  const settings = await load(connectionString, {
    replicaDiscoveryEnabled: false,
    selectors: [
      {
        keyFilter: 'BE_JwtM2MStrategy:SecretKey',
        labelFilter: 'CorpBE'
      }
    ],
    trimKeyPrefixes: ['ConnectionStrings:'],
    keyVaultOptions: {
      credential
    }
  })
  return settings.constructConfigurationObject({ separator: ':' })
}
