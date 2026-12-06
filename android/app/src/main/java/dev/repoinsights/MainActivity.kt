package dev.repoinsights

import android.Manifest
import android.app.Application
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.DateFormat
import java.util.Date

class DashboardViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as InsightsApplication
    var credentials by mutableStateOf<Credentials?>(null)
        private set
    var result by mutableStateOf<DashboardResult?>(null)
        private set
    var busy by mutableStateOf(true)
        private set
    var error by mutableStateOf<String?>(null)
        private set

    init {
        viewModelScope.launch {
            val saved = withContext(Dispatchers.IO) { app.cache.read() }
            credentials = saved?.credentials
            result = saved?.snapshot?.let { DashboardResult(it, true) }
            busy = false
            saved?.credentials?.let { refresh(it, saved.snapshot?.repoId) }
        }
    }

    fun refresh(connection: Credentials, repoId: String? = null) {
        if (busy) return
        viewModelScope.launch {
            busy = true
            error = null
            try {
                result = withContext(Dispatchers.IO) { app.repository.refresh(connection, repoId) }
                credentials = connection
            } catch (failure: Exception) {
                if (failure is kotlinx.coroutines.CancellationException) throw failure
                if (failure is SignInRequired) { credentials = null; result = null }
                if (failure is RepositoryUnavailable) result = null
                error = failure.message ?: "Dashboard unavailable."
            } finally {
                busy = false
            }
        }
    }

    fun registerPush() {
        val connection = credentials ?: return
        if (FirebaseApp.getApps(app).isEmpty()) return
        FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
            viewModelScope.launch {
                try {
                    withContext(Dispatchers.IO) { app.repository.registerDevice(connection, token) }
                } catch (failure: java.io.IOException) {
                    error = failure.message
                }
            }
        }.addOnFailureListener { error = "Could not register notifications." }
    }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme {
                val model: DashboardViewModel = viewModel()
                val permission = androidx.activity.compose.rememberLauncherForActivityResult(
                    ActivityResultContracts.RequestPermission(),
                ) { granted -> if (granted) model.registerPush() }
                DashboardScreen(model, FirebaseApp.getApps(this).isNotEmpty()) {
                    if (Build.VERSION.SDK_INT >= 33) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                    else model.registerPush()
                }
            }
        }
    }
}

@Composable
private fun DashboardScreen(model: DashboardViewModel, pushAvailable: Boolean, registerPush: () -> Unit) {
    var origin by rememberSaveable { mutableStateOf(if (BuildConfig.DEBUG) "http://10.0.2.2:3000" else "") }
    var token by androidx.compose.runtime.remember { mutableStateOf("") }
    var menuOpen by rememberSaveable { mutableStateOf(false) }
    val credentials = model.credentials
    val result = model.result
    Scaffold { innerPadding ->
        LazyColumn(
            modifier = Modifier.padding(innerPadding).padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item { Text("Repo Insights", style = MaterialTheme.typography.headlineLarge) }
            model.error?.let { failure -> item { Text(failure, color = MaterialTheme.colorScheme.error) } }
            if (model.busy) item { CircularProgressIndicator() }
            if (credentials == null) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Create an Android access token in the web dashboard’s account settings.")
                        OutlinedTextField(origin, { origin = it }, label = { Text("Server URL") }, singleLine = true)
                        OutlinedTextField(token, { token = it }, label = { Text("Access token") }, singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                        Button({ model.refresh(Credentials(origin.trim(), token.trim())) }, enabled = !model.busy) { Text("Connect") }
                    }
                }
            } else {
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Button({ model.refresh(credentials, result?.snapshot?.repoId) }, enabled = !model.busy) { Text("Refresh") }
                        if (pushAvailable) TextButton(registerPush) { Text("Enable spike alerts") }
                    }
                }
            }
            if (result != null) {
                val snapshot = result.snapshot
                val data = snapshot.stats
                if (credentials != null && data.repositories.isNotEmpty()) {
                    item {
                        androidx.compose.foundation.layout.Box {
                            TextButton({ menuOpen = true }, enabled = !model.busy) {
                                Text(data.repositories.firstOrNull { it.id == snapshot.repoId }?.name ?: "All repositories")
                            }
                            DropdownMenu(menuOpen, { menuOpen = false }) {
                                val options = listOf(RepositoryOption("", "All repositories")) + data.repositories
                                for (option in options) {
                                    DropdownMenuItem(text = { Text(option.name) }, onClick = {
                                        menuOpen = false
                                        model.refresh(credentials, option.id.ifEmpty { null })
                                    })
                                }
                            }
                        }
                    }
                }
                item {
                    Text(if (result.offline) "Offline snapshot · ${DateFormat.getDateTimeInstance().format(Date(snapshot.savedAt))}"
                        else "${data.start} to ${data.end}")
                }
                item {
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(if (data.names.isEmpty()) "No connected repositories" else data.names.joinToString(),
                                style = MaterialTheme.typography.titleMedium)
                            Text("Views · ${data.current.views} (${data.previous.views} previous)")
                            Text("Clones · ${data.current.clones} (${data.previous.clones} previous)")
                            Text("Stars · ${data.current.stars} (${data.previous.stars} previous)")
                        }
                    }
                }
                item { Text("Daily traffic", style = MaterialTheme.typography.titleMedium) }
                items(data.daily.asReversed(), key = { it.day }) { day ->
                    Text("${day.day} · ${day.views?.toString() ?: "No"} views · ${day.clones?.toString() ?: "No"} clones · ${day.stars} stars")
                }
            }
        }
    }
}
