# Source for ios-app-architecture.png:
#   excalidraw-cli create assets/ios-app-architecture.dsl -o ios.excalidraw
#   excalidraw-cli convert ios.excalidraw -f png -o assets/ios-app-architecture.png
@direction LR
[SwiftUI View] -> [ViewModel] -> [API Service] -> [Network Layer] -> [Backend API] -> [Remote Database]
[API Service] -> [Core Data] -> [ViewModel]
[Core Data] --> [Sync Manager] --> [Remote Database]
